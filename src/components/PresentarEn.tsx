import { useApp } from '../context/AppContext'
import { otrasPlataformas, plataformaDe } from '../domain/canal'
import type { Comprobante } from '../domain/tipos'

/**
 * Cobranzas elige a quién se presenta (y se reclama) una factura cuando la compañía tiene otras
 * plataformas (por ejemplo, Allianz o Iutrace). No cambia la compañía de la factura.
 */
export function PresentarEn({ c }: { c: Comprobante }) {
  const { datos, rol, actualizarComprobante, registrarEvento } = useApp()
  const aseguradoras = datos?.aseguradoras ?? []
  const a = aseguradoras.find((x) => x.id === c.aseguradoraId)
  const otras = otrasPlataformas(a, aseguradoras)
  if (!a || !otras.length || rol !== 'auditoria' || c.tipo !== 'FC') return null
  const actual = plataformaDe(a, c, aseguradoras)?.id ?? null
  function elegir(id: string | null) {
    if (id === actual) return
    actualizarComprobante(c.id, { presentarEn: id })
    registrarEvento(c.id, 'mensaje', `Se presenta y se reclama a ${id ? otras.find((p) => p.id === id)?.nombre : a!.nombre}`)
  }
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Presentar y reclamar a</div>
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-slate-200/70 p-0.5 text-xs font-semibold" role="group" aria-label="Presentar y reclamar a">
        {[{ id: null as string | null, nombre: a.nombre }, ...otras.map((p) => ({ id: p.id as string | null, nombre: p.nombre }))].map((p) => (
          <button
            key={p.id ?? ''}
            type="button"
            aria-pressed={p.id === actual}
            onClick={() => elegir(p.id)}
            className={`rounded-md px-3 py-1 ${p.id === actual ? 'bg-white text-noche shadow-sm' : 'text-slate-500 hover:text-noche'}`}
          >
            {p.nombre}
          </button>
        ))}
      </div>
    </div>
  )
}
