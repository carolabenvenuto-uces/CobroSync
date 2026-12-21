import { useState } from 'react'
import { ClipboardList, MessageSquareReply, Receipt } from 'lucide-react'
import { NotaCreditoModal } from './NotaCreditoModal'
import { useApp } from '../context/AppContext'
import { idPedido, NOMBRE_PEDIDO, ncSinAviso } from '../domain/pedidos'
import type { Comprobante, Pedido, TipoPedido } from '../domain/tipos'
import { diffDias } from '../lib/fechas'
import { formatoFecha } from '../lib/formato'
import { claseSelect } from './ui/Estados'

/**
 * Pedidos de Cobranzas a la sucursal, dentro del legajo de la factura.
 * - Cobranzas: pide algo (error en la factura, refacturar, otro) y lo cierra cuando está resuelto.
 * - Sucursal: ve lo que le pidieron y responde (con eso le llega a Cobranzas).
 * Una nota de crédito que entró sin aviso pide, sola, que la sucursal confirme el motivo.
 */
export function PedidosLegajo({ c }: { c: Comprobante }) {
  const { rol, usuario, hoy, actualizarComprobante, registrarEvento } = useApp()
  const [nuevo, setNuevo] = useState(false)
  const [tipo, setTipo] = useState<TipoPedido | ''>('')
  const [detalle, setDetalle] = useState('')
  const [respuestas, setRespuestas] = useState<Record<string, string>>({})
  const [informarNc, setInformarNc] = useState(false)
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  const pedidos = c.pedidos ?? []
  const abiertos = pedidos.filter((p) => !p.cerrado)
  const sinAviso = ncSinAviso(c)
  if (rol === 'gerencia' || (rol === 'sucursal' && abiertos.length === 0 && !sinAviso)) return null

  const guardar = (lista: Pedido[]) => actualizarComprobante(c.id, { pedidos: lista })

  function pedir() {
    if (!tipo) return
    if (!detalle.trim()) return
    guardar([...pedidos, { id: idPedido(hoy), fecha: hoy, tipo, detalle: detalle.trim(), autor: usuario || 'Cobranzas' }])
    registrarEvento(c.id, 'mensaje', `Pedido de Cobranzas (${NOMBRE_PEDIDO[tipo].toLowerCase()}): ${detalle.trim()}`)
    setDetalle('')
    setNuevo(false)
  }
  function responder(p: Pedido) {
    const texto = (respuestas[p.id] ?? '').trim()
    if (!texto) return
    guardar(pedidos.map((x) => (x.id === p.id ? { ...x, respuesta: { fecha: hoy, autor: usuario || 'Sucursal', texto } } : x)))
    registrarEvento(c.id, 'mensaje', `Respuesta al pedido "${NOMBRE_PEDIDO[p.tipo].toLowerCase()}": ${texto}`)
    setRespuestas({ ...respuestas, [p.id]: '' })
  }
  // La respuesta no alcanzó: Cobranzas contesta y el pedido vuelve a la sucursal (le toca a ella otra vez)
  function volverAPedir(p: Pedido) {
    const texto = (respuestas[p.id] ?? '').trim()
    if (!texto || !p.respuesta) return
    const yo = usuario || 'Cobranzas'
    guardar(
      pedidos.map((x) =>
        x.id === p.id
          ? {
              ...x,
              conversacion: [...(x.conversacion ?? []), { ...p.respuesta!, de: 'sucursal' as const }, { fecha: hoy, autor: yo, de: 'cobranzas' as const, texto }],
              respuesta: null,
              reabierto: hoy,
            }
          : x,
      ),
    )
    registrarEvento(c.id, 'mensaje', `Pedido "${NOMBRE_PEDIDO[p.tipo].toLowerCase()}": vuelve a la sucursal. ${texto}`)
    setRespuestas({ ...respuestas, [p.id]: '' })
  }
  // Lo último que escribió Cobranzas (el pedido o lo que le volvió a pedir), mientras la sucursal no contestó
  const ultimoDeCobranzas = (p: Pedido) => {
    const ultimo = (p.conversacion ?? []).at(-1)
    return ultimo?.de === 'cobranzas' ? ultimo.texto : p.detalle
  }
  function guardarEdicion(p: Pedido) {
    const texto = (editando?.texto ?? '').trim()
    if (!texto || texto === ultimoDeCobranzas(p)) return setEditando(null)
    guardar(
      pedidos.map((x) => {
        if (x.id !== p.id) return x
        const conv = x.conversacion ?? []
        if (conv.at(-1)?.de === 'cobranzas') return { ...x, conversacion: [...conv.slice(0, -1), { ...conv.at(-1)!, texto }], editado: hoy }
        return { ...x, detalle: texto, editado: hoy }
      }),
    )
    registrarEvento(c.id, 'mensaje', `Pedido "${NOMBRE_PEDIDO[p.tipo].toLowerCase()}" corregido: ${texto}`)
    setEditando(null)
  }
  function cerrar(p: Pedido) {
    guardar(pedidos.map((x) => (x.id === p.id ? { ...x, cerrado: { fecha: hoy, autor: usuario || 'Cobranzas' } } : x)))
    registrarEvento(c.id, 'mensaje', `Pedido resuelto: ${NOMBRE_PEDIDO[p.tipo].toLowerCase()}`)
  }

  return (
    <section className="rounded-lg border border-sem-rojo/40 bg-red-50/40 p-3">
      <h3 className="mb-2 flex items-center gap-2 font-bold">
        <ClipboardList className="h-4 w-4 text-red-800" /> Pedidos de Cobranzas
        {abiertos.length + (sinAviso ? 1 : 0) > 0 && <span className="rounded bg-sem-rojo px-1.5 text-xs font-bold text-white">{abiertos.length + (sinAviso ? 1 : 0)}</span>}
      </h3>

      {sinAviso && (
        <div className="mb-2 rounded-md bg-white p-2.5">
          <p className="text-sm">
            <strong>{NOMBRE_PEDIDO.aviso_nc}:</strong> entró de Quiter sin aviso de la sucursal.
          </p>
          {rol === 'sucursal' && (
            <button type="button" onClick={() => setInformarNc(true)} className="mt-2 inline-flex items-center gap-2 rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white hover:bg-marca-oscuro">
              <Receipt className="h-4 w-4" /> Informar la nota de crédito
            </button>
          )}
          {informarNc && <NotaCreditoModal nc={c} onCerrar={() => setInformarNc(false)} />}
        </div>
      )}

      {pedidos.length === 0 && !sinAviso && <p className="text-sm text-slate-500">Sin pedidos para esta factura.</p>}
      <ul className="space-y-2">
        {pedidos.map((p) => (
          <li key={p.id} className={`rounded-md bg-white p-2.5 text-sm ${p.cerrado ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong>{NOMBRE_PEDIDO[p.tipo]}</strong>
              <span className="text-xs text-slate-500">
                {formatoFecha(p.fecha)} · {p.autor}
                {!p.cerrado && !p.respuesta && ` · hace ${diffDias(p.reabierto || p.fecha, hoy)} ${diffDias(p.reabierto || p.fecha, hoy) === 1 ? 'día' : 'días'}`}
                {!p.cerrado && !p.respuesta && p.reabierto && ' · se lo volvieron a pedir'}
                {p.editado && ' · corregido'}
                {p.cerrado && ' · resuelto'}
              </span>
            </div>
            <p className="mt-0.5 text-slate-700">{p.detalle}</p>
            {(p.conversacion ?? []).map((m, i) => (
              <p key={i} className={`mt-1.5 flex items-start gap-1.5 rounded px-2 py-1 text-xs text-slate-700 ${m.de === 'sucursal' ? 'bg-fondo' : 'bg-violet-50'}`}>
                <MessageSquareReply className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${m.de === 'sucursal' ? 'text-marca' : 'text-violet-700'}`} />
                <span>
                  <strong>{m.autor}</strong> ({formatoFecha(m.fecha)}): {m.texto}
                </span>
              </p>
            ))}
            {p.respuesta && (
              <p className="mt-1.5 flex items-start gap-1.5 rounded bg-fondo px-2 py-1 text-xs text-slate-700">
                <MessageSquareReply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-marca" />
                <span>
                  <strong>{p.respuesta.autor}</strong> ({formatoFecha(p.respuesta.fecha)}): {p.respuesta.texto}
                </span>
              </p>
            )}
            {rol === 'sucursal' && !p.cerrado && !p.respuesta && (
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  value={respuestas[p.id] ?? ''}
                  onChange={(e) => setRespuestas({ ...respuestas, [p.id]: e.target.value })}
                  placeholder="Respuesta: número de la factura nueva, de la NC o una aclaración"
                  className={`${claseSelect} min-w-0 flex-1`}
                />
                <button type="button" onClick={() => responder(p)} disabled={!(respuestas[p.id] ?? '').trim()} className="rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                  Responder
                </button>
              </div>
            )}
            {rol === 'auditoria' && !p.cerrado && p.respuesta && (
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  value={respuestas[p.id] ?? ''}
                  onChange={(e) => setRespuestas({ ...respuestas, [p.id]: e.target.value })}
                  placeholder="Si no se resolvió: qué falta"
                  className={`${claseSelect} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  onClick={() => volverAPedir(p)}
                  disabled={!(respuestas[p.id] ?? '').trim()}
                  title="Le contesta a la sucursal y el pedido vuelve a ella"
                  className="rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Volver a pedirle
                </button>
              </div>
            )}
            {rol === 'auditoria' && !p.cerrado && editando?.id === p.id && (
              <div className="mt-2 space-y-2">
                <textarea value={editando.texto} onChange={(e) => setEditando({ id: p.id, texto: e.target.value })} rows={3} className={`${claseSelect} w-full font-normal`} aria-label="Corregir el pedido" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => guardarEdicion(p)} disabled={!editando.texto.trim()} className="rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                    Guardar
                  </button>
                  <button type="button" onClick={() => setEditando(null)} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-fondo">
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {rol === 'auditoria' && !p.cerrado && editando?.id !== p.id && (
              <div className="mt-2 flex gap-4">
                {!p.respuesta && (
                  <button type="button" onClick={() => setEditando({ id: p.id, texto: ultimoDeCobranzas(p) })} className="text-xs font-semibold text-marca hover:underline">
                    Editar
                  </button>
                )}
                <button type="button" onClick={() => cerrar(p)} className="text-xs font-semibold text-marca hover:underline">
                  Dar por resuelto
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {rol === 'auditoria' &&
        (nuevo ? (
          <div className="mt-2 space-y-2 rounded-md bg-white p-2.5">
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoPedido)} className={`${claseSelect} w-full`}>
              <option value="" disabled>Seleccionar el tipo de pedido</option>
              {(['error_factura', 'refacturar', 'aviso_nc', 'otro'] as TipoPedido[]).map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_PEDIDO[t]}
                </option>
              ))}
            </select>
            <textarea
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              rows={2}
              placeholder="Qué hay que corregir (por ejemplo: el importe no coincide con la orden)"
              className={`${claseSelect} w-full`}
            />
            <div className="flex gap-2">
              <button type="button" onClick={pedir} disabled={!tipo || !detalle.trim()} className="rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                Enviar a la sucursal
              </button>
              <button type="button" onClick={() => setNuevo(false)} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-fondo">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setNuevo(true)} className="mt-2 text-sm font-semibold text-marca hover:underline">
            + Pedirle algo a la sucursal
          </button>
        ))}
    </section>
  )
}
