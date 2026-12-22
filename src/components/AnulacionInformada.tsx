import { useState } from 'react'
import { ExternalLink, Receipt } from 'lucide-react'
import { useApp } from '../context/AppContext'
import type { Comprobante } from '../domain/tipos'
import { notasDelAviso } from '../domain/avisoNc'
import { formatoComprobante, formatoFecha, formatoPesos } from '../lib/formato'
import { claseSelect } from './ui/Estados'

/**
 * La sucursal avisó una nota de crédito para esta factura: va arriba de todo en el legajo, para que
 * se vea. Mientras Cobranzas no la confirma, la factura (si es total) no se presenta ni se reclama.
 * Cobranzas puede revisar la NC de Quiter (si ya entró) antes de confirmar.
 */
export function AnulacionInformada({ c }: { c: Comprobante }) {
  const { datos, rol, abrirLegajo, actualizarComprobante, registrarEvento } = useApp()
  const [elegida, setElegida] = useState('')
  const [noCorresponde, setNoCorresponde] = useState<string | null>(null)
  const aviso = c.anulacionInformada
  if (!aviso || c.estado === 'anulada' || c.tipo !== 'FC') return null

  const notas = notasDelAviso(c, datos?.comprobantes ?? [])
  const nc = notas.find((n) => n.id === elegida) ?? notas[0]
  const quien = [...c.eventos].reverse().find((e) => e.tipo === 'nota_credito' && e.area === 'sucursal')?.autor
  const parcial = !!aviso.parcial

  function confirmar() {
    if (nc) {
      actualizarComprobante(nc.id, { ncReferencia: c.id, ncInformada: true })
      registrarEvento(nc.id, 'nota_credito', `Vinculada con ${formatoComprobante(c)} (anula la factura)`)
    }
    // Sin la NC todavía, el aviso queda guardado (con el motivo) para cuando entre de Quiter
    actualizarComprobante(c.id, nc ? { estado: 'anulada', anulacionInformada: null } : { estado: 'anulada' })
    registrarEvento(c.id, 'nota_credito', nc ? `Cobranzas confirmó la anulación con la nota de crédito ${formatoComprobante(nc)}` : 'Cobranzas confirmó la anulación con nota de crédito')
  }
  function rechazar() {
    const motivo = (noCorresponde ?? '').trim()
    if (!motivo) return
    actualizarComprobante(c.id, { anulacionInformada: null })
    // Escrito: le llega a la sucursal como mensaje de Cobranzas
    registrarEvento(c.id, 'mensaje', `La nota de crédito informada no corresponde, la factura sigue vigente: ${motivo}`, true)
    setNoCorresponde(null)
  }

  return (
    <section className="rounded-lg border-2 border-orange-300 bg-orange-50 p-3 text-sm text-orange-950">
      <p className="flex items-start gap-2 font-bold">
        <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
        {parcial ? `La sucursal informó una nota de crédito parcial por ${formatoPesos(aviso.importe ?? 0)}` : 'La sucursal informó que esta factura se anula con nota de crédito'}
      </p>
      <p className="mt-1 text-orange-900">
        {formatoFecha(aviso.fecha)}
        {quien ? ` · ${quien}` : ''} · {aviso.motivo}
      </p>
      {!parcial && rol === 'auditoria' && <p className="mt-1 text-xs text-orange-800">Mientras no la confirmes, no aparece en Presentar ni en Reclamos.</p>}

      {/* La NC de Quiter, para revisarla antes de confirmar */}
      <div className="mt-3 rounded-md border border-orange-200 bg-white p-2.5 text-noche">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nota de crédito en Quiter</p>
        {notas.length === 0 ? (
          <p className="mt-1 text-slate-600">Todavía no entró con la exportación de Quiter.</p>
        ) : (
          <ul className="mt-1 space-y-1.5">
            {notas.map((n) => {
              const pdf = n.documentos.find((d) => d.tipo === 'factura' && d.url)
              return (
                <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {notas.length > 1 && rol === 'auditoria' && !parcial && (
                    <input type="radio" name={`nc-${c.id}`} checked={nc?.id === n.id} onChange={() => setElegida(n.id)} aria-label={`Elegir ${formatoComprobante(n)}`} />
                  )}
                  <button type="button" onClick={() => abrirLegajo(n.id)} className="font-semibold text-marca hover:underline">
                    {formatoComprobante(n)}
                  </button>
                  <span className="text-slate-600">
                    {formatoFecha(n.fecha)} · {formatoPesos(Math.abs(n.total))}
                  </span>
                  {pdf?.url ? (
                    <a href={pdf.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-marca hover:underline">
                      Ver el PDF <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-500">Sin PDF</span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {rol === 'auditoria' && !parcial && noCorresponde === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={confirmar} className="rounded-lg bg-noche px-3 py-1.5 text-xs font-semibold text-white hover:bg-noche-claro">
            {nc ? `Confirmar anulación con ${formatoComprobante(nc)}` : 'Confirmar anulación'}
          </button>
          <button type="button" onClick={() => setNoCorresponde('')} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">
            No corresponde
          </button>
        </div>
      )}
      {rol === 'auditoria' && noCorresponde !== null && (
        <div className="mt-3 space-y-2">
          <textarea
            value={noCorresponde}
            onChange={(e) => setNoCorresponde(e.target.value)}
            rows={2}
            placeholder="Por qué no corresponde (le llega a la sucursal)"
            className={`${claseSelect} w-full font-normal`}
          />
          <div className="flex gap-2">
            <button type="button" onClick={rechazar} disabled={!noCorresponde.trim()} className="rounded-lg bg-noche px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
              Avisar a la sucursal
            </button>
            <button type="button" onClick={() => setNoCorresponde(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold">
              Cancelar
            </button>
          </div>
        </div>
      )}
      {rol === 'auditoria' && parcial && <p className="mt-2 text-xs text-orange-800">Se descuenta del saldo cuando llega la nota de crédito de Quiter (o al vincularla desde la NC).</p>}
      {rol === 'sucursal' && <p className="mt-2 text-xs text-orange-800">{parcial ? 'Se aplica cuando llega la nota de crédito de Quiter.' : 'Cobranzas la revisa y confirma la anulación.'}</p>}
    </section>
  )
}
