import { useApp } from '../context/AppContext'
import { otrasPlataformas, plataformaDe } from '../domain/canal'
import type { Comprobante } from '../domain/tipos'

/**
 * Cobranzas elige dónde se presenta una factura cuando la compañía tiene otras plataformas
 * (por ejemplo, Allianz o Utrace). No cambia la compañía: solo la fila en la que aparece en Presentar.
 */
export function PresentarEn({ c }: { c: Comprobante }) {
  const { datos, rol, actualizarComprobante, registrarEvento } = useApp()
  const a = datos?.aseguradoras.find((x) => x.id === c.aseguradoraId)
  const otras = otrasPlataformas(a)
  if (!a || !otras.length || rol !== 'auditoria' || c.tipo !== 'FC') return null
  const actual = plataformaDe(a, c) ?? null
  function elegir(p: string | null) {
    if (p === actual) return
    actualizarComprobante(c.id, { presentarEn: p })
    registrarEvento(c.id, 'mensaje', `Se presenta en ${p ?? a!.nombre}`)
  }
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Presentar en</div>
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-slate-200/70 p-0.5 text-xs font-semibold" role="group" aria-label="Presentar en">
        {[null, ...otras].map((p) => (
          <button
            key={p ?? ''}
            type="button"
            aria-pressed={p === actual}
            onClick={() => elegir(p)}
            className={`rounded-md px-3 py-1 ${p === actual ? 'bg-white text-noche shadow-sm' : 'text-slate-500 hover:text-noche'}`}
          >
            {p ?? a.nombre}
          </button>
        ))}
      </div>
    </div>
  )
}
