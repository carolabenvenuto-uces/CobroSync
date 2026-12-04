import { useState } from 'react'
import { CirclePause, X } from 'lucide-react'
import { EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { Tabla, type Columna } from '../components/ui/Tabla'
import { useApp } from '../context/AppContext'
import { facturasPorNumero } from '../domain/ingresos'
import { MOTIVOS_PAUSA, OTRO_PROBLEMA, textoProblema } from '../domain/pausa'
import type { Comprobante } from '../domain/tipos'
import { descargarExcel, fechaExcel } from '../lib/exportar'
import { diffDias } from '../lib/fechas'
import { formatoComprobante, formatoFecha, formatoPesos } from '../lib/formato'

/**
 * Seguimiento → En pausa: las facturas trabadas por un problema que resuelve Cobranzas con la compañía
 * (error de la plataforma, siniestro inhabilitado, patente no encontrada…). Es lo que en la planilla
 * se marcaba en rojo. Al tocar una se abre el legajo, desde donde se reanuda.
 */
export default function EnPausa() {
  const { datos, hoy, abrirLegajo } = useApp()
  const [varias, setVarias] = useState(false)
  const nombre = (id: string) => datos?.aseguradoras.find((a) => a.id === id)?.nombre ?? id
  const filas = (datos?.comprobantes ?? []).filter((c) => c.pausa && c.estado !== 'cobrada' && c.estado !== 'anulada')
  const motivo = (c: Comprobante) => (c.pausa!.motivo === OTRO_PROBLEMA ? 'Otro motivo' : c.pausa!.motivo)
  const paso = (c: Comprobante) => (c.fechaPresentacion ? 'Presentada' : 'Sin presentar')

  const columnas: Columna<Comprobante>[] = [
    {
      clave: 'factura',
      movil: 'titulo',
      titulo: 'Factura',
      orden: (c) => c.numero,
      celda: (c) => (
        <div>
          <div className="whitespace-nowrap font-semibold">{formatoComprobante(c)}</div>
          <div className="text-[11px] text-slate-500">{[c.siniestro, c.patente].filter(Boolean).join(' · ')}</div>
        </div>
      ),
    },
    { clave: 'compania', titulo: 'Compañía', filtro: (c) => nombre(c.aseguradoraId), celda: (c) => <span className="whitespace-nowrap">{nombre(c.aseguradoraId)}</span> },
    { clave: 'sucursal', titulo: 'Sucursal', filtro: (c) => c.sucursal, celda: (c) => <span className="whitespace-nowrap">{c.sucursal}</span> },
    { clave: 'motivo', titulo: 'Motivo', filtro: motivo, celda: (c) => <span className="whitespace-nowrap font-semibold text-sky-800">{motivo(c)}</span> },
    {
      clave: 'comentario',
      movil: 'ancha',
      titulo: 'Comentario',
      celda: (c) => (
        <span className="block max-w-80 truncate text-xs text-slate-600" title={c.pausa!.comentario}>
          {c.pausa!.comentario || '—'}
        </span>
      ),
    },
    { clave: 'paso', titulo: 'Paso', filtro: paso, celda: (c) => <span className="whitespace-nowrap text-xs">{paso(c)}</span> },
    { clave: 'desde', titulo: 'Desde', orden: (c) => c.pausa!.fecha, celda: (c) => <span className="whitespace-nowrap">{formatoFecha(c.pausa!.fecha)}</span> },
    { clave: 'dias', titulo: 'Días', derecha: true, orden: (c) => diffDias(c.pausa!.fecha, hoy), celda: (c) => <span className="tabular-nums">{diffDias(c.pausa!.fecha, hoy)}</span> },
    { clave: 'total', titulo: 'Total', derecha: true, orden: (c) => c.total, celda: (c) => <span className="whitespace-nowrap tabular-nums">{formatoPesos(c.total)}</span> },
  ]

  return (
    <>
      <EncabezadoPagina
        titulo="En pausa"
        subtitulo="Facturas trabadas por un problema que resuelve Cobranzas con la compañía. Tocá una para ver el legajo y reanudarla."
        acciones={
          <button type="button" onClick={() => setVarias(true)} className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro">
            <CirclePause className="h-4 w-4" /> Poner varias en pausa
          </button>
        }
      />
      {varias && <PausarVarias onCerrar={() => setVarias(false)} />}
      <Tabla
        id="en-pausa"
        filas={filas}
        columnas={columnas}
        clave={(c) => c.id}
        onFila={(c) => abrirLegajo(c.id)}
        buscar={(c) => [formatoComprobante(c), c.siniestro, c.patente, nombre(c.aseguradoraId), c.sucursal, c.pausa!.motivo, c.pausa!.comentario].join(' ')}
        textoBusqueda="Buscar por factura, siniestro, compañía o comentario"
        ordenInicial={{ clave: 'dias', dir: 'desc' }}
        vacio='No hay facturas en pausa. Se ponen desde el legajo, con "Hay un problema".'
        exportar={(l) =>
          descargarExcel(
            `en-pausa-${hoy}`,
            ['Factura', 'Compañía', 'Sucursal', 'Siniestro', 'Patente', 'Motivo', 'Comentario', 'Paso', 'Desde', 'Días', 'Total'],
            l.map((c) => [formatoComprobante(c), nombre(c.aseguradoraId), c.sucursal, c.siniestro, c.patente, motivo(c), c.pausa!.comentario, paso(c), fechaExcel(c.pausa!.fecha), diffDias(c.pausa!.fecha, hoy), c.total]),
          )
        }
        resumen={(l) => (
          <>
            <strong>{l.length}</strong> en pausa · {formatoPesos(l.reduce((t, c) => t + c.total, 0))}
          </>
        )}
      />
    </>
  )
}

/** Varias facturas a la vez: se pegan los números (por ejemplo, las que estaban en rojo en la planilla). */
function PausarVarias({ onCerrar }: { onCerrar: () => void }) {
  const { datos, hoy, usuario, actualizarComprobante, registrarEvento } = useApp()
  const [numeros, setNumeros] = useState('')
  const [motivo, setMotivo] = useState<string>(OTRO_PROBLEMA)
  const [comentario, setComentario] = useState('')
  const [hecho, setHecho] = useState<number | null>(null)
  const facturas = (datos?.comprobantes ?? []).filter((c) => c.tipo === 'FC')
  const { ids, noEncontradas } = facturasPorNumero(numeros, facturas)
  const elegidas = ids.map((id) => facturas.find((c) => c.id === id)!)
  const yaEnPausa = elegidas.filter((c) => c.pausa)
  const cerradas = elegidas.filter((c) => !c.pausa && (c.estado === 'cobrada' || c.estado === 'anulada'))
  const paraPausar = elegidas.filter((c) => !c.pausa && c.estado !== 'cobrada' && c.estado !== 'anulada')
  const listo = paraPausar.length > 0 && (motivo !== OTRO_PROBLEMA || !!comentario.trim())

  function pausar() {
    if (!listo) return
    const texto = textoProblema(motivo, comentario)
    for (const c of paraPausar) {
      actualizarComprobante(c.id, { pausa: { motivo, comentario: comentario.trim(), fecha: hoy, autor: usuario || 'Cobranzas' } })
      registrarEvento(c.id, 'mensaje', `En pausa: ${texto}`, false, true)
    }
    setHecho(paraPausar.length)
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-noche/30 p-4" role="dialog" aria-modal="true" onClick={onCerrar}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-extrabold text-noche">Poner varias en pausa</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
            <X className="h-5 w-5" />
          </button>
        </div>
        {hecho !== null ? (
          <div className="mt-4 space-y-3 text-sm">
            <p className="font-semibold text-teal-800">
              {hecho} {hecho === 1 ? 'factura quedó' : 'facturas quedaron'} en pausa.
            </p>
            <p className="text-slate-600">A cada una le podés sumar el detalle con una nota interna en su legajo.</p>
            <button type="button" onClick={onCerrar} className="rounded-lg bg-marca px-4 py-2 font-semibold text-white hover:bg-marca-oscuro">
              Listo
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3 text-sm">
            <label className="block text-xs font-semibold text-slate-600">
              Números de factura
              <textarea
                value={numeros}
                onChange={(e) => setNumeros(e.target.value)}
                rows={6}
                placeholder={'Uno por renglón o separados por coma, por ejemplo:\n21 - 00017323\n19-16399'}
                className={`${claseSelect} mt-1 block w-full font-normal`}
              />
            </label>
            {numeros.trim() && (
              <ul className="space-y-1 text-xs">
                <li className="font-semibold text-sky-800">{paraPausar.length} para poner en pausa</li>
                {yaEnPausa.length > 0 && <li className="text-slate-600">{yaEnPausa.length} ya estaban en pausa (no se tocan)</li>}
                {cerradas.length > 0 && <li className="text-slate-600">Cobradas o anuladas (no se tocan): {cerradas.map((c) => `${c.puntoVenta}-${c.numero}`).join(', ')}</li>}
                {noEncontradas.length > 0 && <li className="font-semibold text-orange-800">No están en CobroSync: {noEncontradas.join(', ')}</li>}
              </ul>
            )}
            <label className="block text-xs font-semibold text-slate-600">
              Motivo
              <select value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${claseSelect} mt-1 block w-full`}>
                {MOTIVOS_PAUSA.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Comentario {motivo === OTRO_PROBLEMA && '(obligatorio)'}
              <textarea
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                rows={2}
                placeholder="Por ejemplo: estaban en rojo en la planilla, falta revisar cada una"
                className={`${claseSelect} mt-1 block w-full font-normal`}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onCerrar} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                Cancelar
              </button>
              <button type="button" disabled={!listo} onClick={pausar} className="rounded-lg bg-marca px-4 py-2 font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
                Poner {paraPausar.length || ''} en pausa
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
