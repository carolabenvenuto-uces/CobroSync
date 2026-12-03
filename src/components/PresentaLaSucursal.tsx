import { useState } from 'react'
import { Send } from 'lucide-react'
import { claseSelect } from './ui/Estados'
import { useApp } from '../context/AppContext'
import { laPresentaLaSucursal } from '../domain/plazos'
import type { Comprobante } from '../domain/tipos'
import { sumarDias } from '../lib/fechas'
import { formatoFecha } from '../lib/formato'

/**
 * Las facturas de una compañía que presenta cada sucursal (RDA): en vez de pedir documentación,
 * la sucursal (o Cobranzas) marca cuándo se presentó, con el número de OT. Desde ahí sigue como
 * cualquier otra: vence con el plazo de pago de la compañía y Cobranzas reclama.
 */
export function PresentaLaSucursal({ c }: { c: Comprobante }) {
  const { datos, rol, hoy, sucursal, actualizarComprobante, registrarEvento } = useApp()
  const aseguradora = datos?.aseguradoras.find((a) => a.id === c.aseguradoraId)
  const [ot, setOt] = useState(c.siniestro)
  const [fecha, setFecha] = useState(hoy)
  if (c.tipo !== 'FC' || !laPresentaLaSucursal(c.aseguradoraId)) return null
  const nombre = aseguradora?.nombre ?? 'la compañía'

  if (c.fechaPresentacion) {
    return (
      <section className="rounded-lg border border-slate-200 bg-fondo px-3 py-2.5 text-sm">
        <h3 className="font-bold">Presentación</h3>
        <p className="mt-0.5 text-slate-600">
          La presenta la sucursal. Presentada a {nombre} el <strong>{formatoFecha(c.fechaPresentacion)}</strong>
          {c.siniestro ? (
            <>
              {' '}· OT <strong>{c.siniestro}</strong>
            </>
          ) : null}
          .
        </p>
      </section>
    )
  }
  if (c.estado === 'anulada' || c.estado === 'cobrada') return null

  const puede = rol === 'auditoria' || (rol === 'sucursal' && c.sucursal === sucursal)
  const listo = !!ot.trim() && !!fecha && fecha <= hoy
  function marcar() {
    if (!listo) return
    actualizarComprobante(c.id, {
      siniestro: ot.trim(),
      fechaPresentacion: fecha,
      vencimiento: sumarDias(fecha, aseguradora?.plazoPagoDias ?? 30),
      estado: 'presentada',
    })
    registrarEvento(c.id, 'presentacion', `Presentada a ${nombre} el ${formatoFecha(fecha)} · OT ${ot.trim()}${rol === 'auditoria' ? ' (lo cargó Cobranzas)' : ''}`)
  }

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm">
      <h3 className="font-bold">Presentación</h3>
      <p className="mt-0.5 text-slate-600">
        A {nombre} la presenta la sucursal. No hace falta subir documentación: marcala cuando la presentes.
      </p>
      {puede ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block text-[11px] font-semibold text-slate-600">
            Número de OT
            <input value={ot} onChange={(e) => setOt(e.target.value)} placeholder="Por ejemplo 8463227" className={`${claseSelect} mt-1 block w-40 font-normal`} />
          </label>
          <label className="block text-[11px] font-semibold text-slate-600">
            Fecha de presentación
            <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} className={`${claseSelect} mt-1 block font-normal`} />
          </label>
          <button
            type="button"
            disabled={!listo}
            onClick={marcar}
            className="inline-flex items-center gap-1.5 rounded-lg bg-marca px-3 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Marcar presentada
          </button>
        </div>
      ) : (
        <p className="mt-1 text-xs text-slate-500">Todavía no se presentó.</p>
      )}
    </section>
  )
}
