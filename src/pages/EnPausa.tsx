import { EncabezadoPagina } from '../components/ui/Card'
import { Tabla, type Columna } from '../components/ui/Tabla'
import { useApp } from '../context/AppContext'
import { OTRO_PROBLEMA } from '../domain/pausa'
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
      <EncabezadoPagina titulo="En pausa" subtitulo="Facturas trabadas por un problema que resuelve Cobranzas con la compañía. Tocá una para ver el legajo y reanudarla." />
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
