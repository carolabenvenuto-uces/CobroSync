import { useState } from 'react'
import { CirclePause, CirclePlay, TriangleAlert } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { MOTIVOS_PAUSA, MOTIVOS_SUCURSAL, OTRO_PROBLEMA, textoProblema } from '../domain/pausa'
import { idPedido, NOMBRE_PEDIDO } from '../domain/pedidos'
import type { Comprobante } from '../domain/tipos'
import { diffDias } from '../lib/fechas'
import { formatoFecha } from '../lib/formato'
import { claseSelect } from './ui/Estados'

/**
 * "Hay un problema" en el legajo (Cobranzas): motivo, comentario y quién lo resuelve.
 *  - La sucursal: queda como pedido (lo ve con el motivo y el comentario, y responde).
 *  - Cobranzas o la compañía: la factura queda En pausa hasta que se reanuda.
 * La sucursal, de una factura en pausa, ve solo "En revisión de Cobranzas".
 */
export function ProblemaLegajo({ c }: { c: Comprobante }) {
  const { rol, usuario, hoy, actualizarComprobante, registrarEvento } = useApp()
  const [abierto, setAbierto] = useState(false)
  const [quien, setQuien] = useState<'sucursal' | 'cobranzas'>('cobranzas')
  const [motivo, setMotivo] = useState('')
  const [comentario, setComentario] = useState('')
  const [notaReanudar, setNotaReanudar] = useState('')
  const [reanudando, setReanudando] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)

  if (c.tipo !== 'FC' || c.estado === 'anulada' || c.estado === 'cobrada') return null

  if (rol === 'sucursal') {
    if (!c.pausa) return null
    return <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">En revisión de Cobranzas.</p>
  }
  if (rol !== 'auditoria') {
    return c.pausa ? <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">En pausa: {textoProblema(c.pausa.motivo, c.pausa.comentario)}</p> : null
  }

  const listo = !!motivo && (motivo !== OTRO_PROBLEMA || !!comentario.trim())

  function guardar() {
    if (!listo) return
    const texto = textoProblema(motivo, comentario)
    if (quien === 'cobranzas') {
      actualizarComprobante(c.id, { pausa: { motivo, comentario: comentario.trim(), fecha: hoy, autor: usuario || 'Cobranzas' } })
      registrarEvento(c.id, 'mensaje', `En pausa: ${texto}`, false, true)
    } else {
      const tipo = MOTIVOS_SUCURSAL.find((m) => m.motivo === motivo)?.tipo ?? 'otro'
      const detalle = motivo === OTRO_PROBLEMA ? comentario.trim() : textoProblema(motivo, comentario)
      actualizarComprobante(c.id, { pedidos: [...(c.pedidos ?? []), { id: idPedido(hoy), fecha: hoy, tipo, detalle, autor: usuario || 'Cobranzas' }] })
      registrarEvento(c.id, 'mensaje', `Pedido de Cobranzas (${NOMBRE_PEDIDO[tipo].toLowerCase()}): ${detalle}`)
    }
    setAbierto(false)
    setMotivo('')
    setComentario('')
  }

  function reanudar() {
    if (!c.pausa) return
    const nota = notaReanudar.trim()
    actualizarComprobante(c.id, { pausa: null })
    registrarEvento(c.id, 'mensaje', `Se reanudó (estaba en pausa: ${textoProblema(c.pausa.motivo, c.pausa.comentario)})${nota ? `. ${nota}` : ''}`, false, true)
    setReanudando(false)
    setNotaReanudar('')
  }

  function guardarComentario() {
    if (!c.pausa || editando === null) return
    const nuevo = editando.trim()
    setEditando(null)
    if (nuevo === (c.pausa.comentario ?? '').trim() || (c.pausa.motivo === OTRO_PROBLEMA && !nuevo)) return
    actualizarComprobante(c.id, { pausa: { ...c.pausa, comentario: nuevo } })
    registrarEvento(c.id, 'mensaje', `En pausa (corregido): ${textoProblema(c.pausa.motivo, nuevo)}`, false, true)
  }

  if (c.pausa) {
    const dias = diffDias(c.pausa.fecha, hoy)
    return (
      <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-sky-900">
          <CirclePause className="h-4 w-4" /> En pausa · {c.pausa.motivo === OTRO_PROBLEMA ? 'Otro motivo' : c.pausa.motivo}
          <span className="text-xs font-normal text-sky-800">
            desde el {formatoFecha(c.pausa.fecha)} ({dias} {dias === 1 ? 'día' : 'días'}) · {c.pausa.autor}
          </span>
        </div>
        {editando !== null ? (
          <div className="mt-2 space-y-2">
            <textarea value={editando} onChange={(e) => setEditando(e.target.value)} rows={3} className={`${claseSelect} w-full font-normal`} aria-label="Corregir el comentario" />
            <div className="flex gap-2">
              <button type="button" onClick={guardarComentario} disabled={c.pausa.motivo === OTRO_PROBLEMA && !editando.trim()} className="rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
                Guardar
              </button>
              <button type="button" onClick={() => setEditando(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <>
            {c.pausa.comentario && <p className="mt-1 whitespace-pre-wrap text-slate-700">{c.pausa.comentario}</p>}
            <button type="button" onClick={() => setEditando(c.pausa?.comentario ?? '')} className="mt-1 text-xs font-semibold text-sky-900 hover:underline">
              {c.pausa.comentario ? 'Editar el comentario' : 'Agregar un comentario'}
            </button>
          </>
        )}
        <p className="mt-1 text-[11px] text-slate-500">No sale en Presentar ni en Reclamos. La sucursal ve solo "En revisión de Cobranzas".</p>
        {reanudando ? (
          <div className="mt-2 space-y-2">
            <input value={notaReanudar} onChange={(e) => setNotaReanudar(e.target.value)} placeholder="Cómo se resolvió (opcional)" className={`${claseSelect} w-full`} />
            <div className="flex gap-2">
              <button type="button" onClick={reanudar} className="inline-flex items-center gap-1.5 rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white hover:bg-marca-oscuro">
                <CirclePlay className="h-4 w-4" /> Reanudar
              </button>
              <button type="button" onClick={() => setReanudando(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setReanudando(true)} className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100">
            <CirclePlay className="h-4 w-4" /> Ya se resolvió: reanudar
          </button>
        )}
      </div>
    )
  }

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">
        <TriangleAlert className="h-4 w-4" /> Hay un problema
      </button>
    )
  }

  const motivos = quien === 'cobranzas' ? [...MOTIVOS_PAUSA] : MOTIVOS_SUCURSAL.map((m) => m.motivo)
  return (
    <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm">
      <div className="font-semibold text-orange-900">¿Quién lo resuelve?</div>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['cobranzas', 'Cobranzas / la compañía', 'Queda en pausa'],
            ['sucursal', 'La sucursal', 'Se le pide, con el motivo'],
          ] as const
        ).map(([k, titulo, ayuda]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setQuien(k)
              setMotivo('')
            }}
            aria-pressed={quien === k}
            className={`rounded-lg border px-3 py-2 text-left ${quien === k ? 'border-marca bg-white ring-2 ring-marca/20' : 'border-slate-200 bg-white/60 hover:bg-white'}`}
          >
            <span className="block text-xs font-bold text-noche">{titulo}</span>
            <span className="block text-[11px] text-slate-500">{ayuda}</span>
          </button>
        ))}
      </div>
      <select value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${claseSelect} w-full`} aria-label="Motivo">
        <option value="" disabled>
          Elegir el motivo
        </option>
        {motivos.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        rows={3}
        placeholder={motivo === OTRO_PROBLEMA ? 'Contá cuál es el problema (obligatorio)' : quien === 'sucursal' ? 'Qué tiene que hacer o aportar la sucursal' : 'Desarrollá el problema (por ejemplo, cómo se reclamó a la compañía)'}
        className={`${claseSelect} w-full font-normal`}
      />
      <div className="flex gap-2">
        <button type="button" disabled={!listo} onClick={guardar} className="flex-1 rounded-lg bg-orange-600 px-3 py-2 font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
          {quien === 'cobranzas' ? 'Poner en pausa' : 'Pedírselo a la sucursal'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700">
          Cancelar
        </button>
      </div>
      <p className="text-[11px] text-slate-500">{quien === 'cobranzas' ? 'Queda como nota interna en la conversación: la sucursal no lo ve.' : 'La sucursal lo ve en sus pedidos, con una notificación.'}</p>
    </div>
  )
}
