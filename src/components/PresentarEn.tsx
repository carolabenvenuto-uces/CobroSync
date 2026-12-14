import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { otrasPlataformas, plataformaDe } from '../domain/canal'
import type { Comprobante } from '../domain/tipos'

/**
 * Cobranzas elige a quién se presenta (y se reclama) una factura cuando la compañía tiene otras
 * plataformas (por ejemplo, Allianz o Utrace). No cambia la compañía de la factura.
 * Si ya estaba presentada, se elige si vuelve a Presentar (se mandó al lugar equivocado) o si solo
 * cambia a quién se reclama.
 */
export function PresentarEn({ c, alRevisar, elegido, onElegir }: { c: Comprobante; alRevisar?: boolean; elegido?: boolean; onElegir?: () => void }) {
  const { datos, rol, actualizarComprobante, registrarEvento } = useApp()
  const [preguntar, setPreguntar] = useState<string | null | undefined>(undefined)
  const aseguradoras = datos?.aseguradoras ?? []
  const a = aseguradoras.find((x) => x.id === c.aseguradoraId)
  const otras = otrasPlataformas(a, aseguradoras)
  if (!a || !otras.length || rol !== 'auditoria' || c.tipo !== 'FC') return null
  const actual = plataformaDe(a, c, aseguradoras)?.id ?? null
  const nombre = (id: string | null) => (id ? otras.find((p) => p.id === id)?.nombre : a.nombre) ?? ''
  const presentada = !!c.fechaPresentacion && c.estado !== 'cobrada' && c.estado !== 'anulada' && !c.reenviar
  function cambiar(id: string | null, volverAPresentar: boolean) {
    setPreguntar(undefined)
    actualizarComprobante(c.id, volverAPresentar ? { presentarEn: id, reenviar: true } : { presentarEn: id })
    registrarEvento(
      c.id,
      'mensaje',
      volverAPresentar
        ? `Se había presentado a ${nombre(actual)} por error: vuelve a Presentar para presentarla a ${nombre(id)}, y se reclama ahí`
        : `Se presenta y se reclama a ${nombre(id)}`,
    )
  }
  // En Revisar no hay nada marcado hasta que se elige mirando la orden (puede estar facturada a Allianz y ser de Utrace)
  const marcado = (id: string | null) => (alRevisar && !elegido ? false : id === actual)
  function elegir(id: string | null) {
    onElegir?.()
    if (id === actual) return setPreguntar(undefined)
    if (presentada) return setPreguntar(id)
    cambiar(id, false)
  }
  return (
    <div>
      <div className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${alRevisar && !elegido ? 'text-orange-700' : 'text-slate-500'}`}>
        {alRevisar ? 'Según la orden, se presenta y se reclama a' : 'Presentar y reclamar a'}
      </div>
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-slate-200/70 p-0.5 text-xs font-semibold" role="group" aria-label="Presentar y reclamar a">
        {[{ id: null as string | null, nombre: a.nombre }, ...otras.map((p) => ({ id: p.id as string | null, nombre: p.nombre }))].map((p) => (
          <button
            key={p.id ?? ''}
            type="button"
            aria-pressed={marcado(p.id)}
            onClick={() => elegir(p.id)}
            className={`rounded-md px-3 py-1 ${marcado(p.id) ? 'bg-white text-noche shadow-sm' : 'text-slate-500 hover:text-noche'}`}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      {preguntar !== undefined && (
        <div className="mt-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-950">
          <p>
            Ya está presentada a <strong>{nombre(actual)}</strong>. ¿Hay que presentarla a <strong>{nombre(preguntar)}</strong>?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => cambiar(preguntar, true)} className="rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white hover:bg-marca-oscuro">
              Sí, vuelve a Presentar
            </button>
            <button type="button" onClick={() => cambiar(preguntar, false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-fondo">
              No, ya está presentada ahí: solo cambiar a quién se reclama
            </button>
            <button type="button" onClick={() => setPreguntar(undefined)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-noche">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
