import { useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { comprobantesPorNumero, conMovimiento } from '../domain/eliminar'
import { formatoComprobante, formatoFecha, formatoPesos } from '../lib/formato'
import { eliminarCargadosEnGoogle } from '../services/google'
import { claseSelect } from './ui/Estados'

/**
 * Comprobantes que entraron por error con el Excel de Quiter (por ejemplo, de otra empresa que usa
 * Quiter). Se pegan los números; solo se eliminan los que no tienen ningún movimiento. En la planilla
 * de control las filas se vacían (no se borran), así no se corren los días de abajo.
 */
export function EliminarCargados({ onCerrar }: { onCerrar: () => void }) {
  const { datos, fuente, quitarComprobantes } = useApp()
  const [numeros, setNumeros] = useState('')
  const [motivo, setMotivo] = useState('No corresponde a SVA (Excel de Quiter de otra empresa)')
  const [sacados, setSacados] = useState<Set<string>>(new Set())
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState<string | null>(null)
  const nombreCompania = (id: string) => datos?.aseguradoras.find((a) => a.id === id)?.nombre ?? id
  const { encontrados, noEncontrados } = comprobantesPorNumero(numeros, datos?.comprobantes ?? [])
  const sePueden = encontrados.filter((c) => !conMovimiento(c) && !sacados.has(c.id))

  async function eliminar() {
    setEnviando(true)
    setError('')
    try {
      const r = await eliminarCargadosEnGoogle(
        sePueden.map((c) => c.id),
        motivo,
      )
      quitarComprobantes(r.eliminados)
      const p = r.planilla
      setHecho(
        `Se eliminaron ${r.eliminados.length} de CobroSync (quedan copiados en la pestaña "Eliminados" de la planilla de datos).` +
          (p.error
            ? ` No se pudo vaciar en la planilla de control: ${p.error}`
            : p.configurada
              ? p.filas.length
                ? ` En la pestaña Quiter de la planilla de control se vaciaron las filas ${p.filas.join(', ')} (no se borraron: lo de abajo no se movió).`
                : ' En la pestaña Quiter de la planilla de control no estaban.'
              : ''),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-noche/40 p-4" onClick={() => !enviando && onCerrar()}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-noche">Eliminar cargados por error</h2>
            <p className="text-sm text-slate-600">Para los que entraron con el Excel de Quiter y no corresponden. Solo se eliminan los que no tienen ningún movimiento.</p>
          </div>
          <button type="button" disabled={enviando} onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
            <X className="h-5 w-5" />
          </button>
        </div>
        {hecho ? (
          <div className="mt-4 space-y-3">
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{hecho}</p>
            <button type="button" onClick={onCerrar} className="rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro">
              Listo
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <label className="block text-xs font-semibold text-slate-600">
              Números (uno por renglón o separados por coma)
              <textarea
                rows={3}
                value={numeros}
                onChange={(e) => setNumeros(e.target.value)}
                placeholder={'16 - 00000001\n16 - 00000002'}
                className={`${claseSelect} mt-1 block w-full font-normal`}
              />
            </label>
            {noEncontrados.length > 0 && <p className="text-xs text-orange-800">No están en CobroSync: {noEncontrados.join(', ')}</p>}
            {encontrados.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {encontrados.map((c) => {
                  const porque = conMovimiento(c)
                  const elegido = !porque && !sacados.has(c.id)
                  return (
                    <li key={c.id} className={`flex items-center gap-3 px-3 py-2 ${porque ? 'bg-fondo text-slate-500' : ''}`}>
                      <input
                        type="checkbox"
                        checked={elegido}
                        disabled={!!porque || enviando}
                        onChange={(e) =>
                          setSacados((s) => {
                            const n = new Set(s)
                            if (e.target.checked) n.delete(c.id)
                            else n.add(c.id)
                            return n
                          })
                        }
                        aria-label={`Eliminar ${formatoComprobante(c)}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{formatoComprobante(c)}</span>
                        <span className="text-slate-500">
                          {' '}
                          · {c.sucursal} · {nombreCompania(c.aseguradoraId)} · {formatoFecha(c.fecha)} · ref. {c.ref || '—'}
                        </span>
                        {porque && <span className="block text-xs text-orange-800">No se puede: {porque}</span>}
                      </span>
                      <span className="tabular-nums">{formatoPesos(c.total)}</span>
                    </li>
                  )
                })}
              </ul>
            )}
            <label className="block text-xs font-semibold text-slate-600">
              Motivo
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${claseSelect} mt-1 block w-full font-normal`} />
            </label>
            {error && <p className="text-sm text-red-800">{error}</p>}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {fuente.tipo !== 'google' && <span className="mr-auto text-xs text-slate-500">En la versión de prueba no se elimina nada.</span>}
              <button type="button" disabled={enviando} onClick={onCerrar} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-fondo">
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviando || !sePueden.length || !motivo.trim() || fuente.tipo !== 'google'}
                onClick={() => void eliminar()}
                className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> {enviando ? 'Eliminando…' : `Eliminar ${sePueden.length}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
