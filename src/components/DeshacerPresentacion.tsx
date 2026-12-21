import { useState } from 'react'
import { Undo2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { deshacerPresentacionEnGoogle } from '../services/google'
import type { Comprobante } from '../domain/tipos'
import { formatoFecha } from '../lib/formato'
import { claseSelect } from './ui/Estados'

/**
 * Presentada por error: vuelve a Presentar como estaba (sin fecha de presentación ni vencimiento).
 * En la versión de Google también se borra la fecha de la pestaña Diario de la planilla de control.
 * El mail que ya salió no se recupera.
 */
export function DeshacerPresentacion({ c, compacto = false, onListo }: { c: Comprobante; compacto?: boolean; onListo?: (texto: string, error?: boolean) => void }) {
  const { rol, fuente, guardado, refrescarComprobantes, actualizarComprobante, registrarEvento } = useApp()
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')

  if (rol !== 'auditoria' || c.tipo !== 'FC' || !c.fechaPresentacion || c.estado === 'cobrada' || c.estado === 'anulada') return null

  async function deshacer() {
    setTrabajando(true)
    setError('')
    try {
      if (fuente.tipo === 'google') {
        const r = await deshacerPresentacionEnGoogle(c.id, motivo.trim())
        refrescarComprobantes(r.comprobantes)
        const nota = r.planilla.error ? ` No se pudo borrar la fecha en la planilla de control: ${r.planilla.error}` : ''
        onListo?.(`Volvió a Presentar.${nota}`, !!r.planilla.error)
      } else {
        actualizarComprobante(c.id, { fechaPresentacion: null, vencimiento: null, estado: 'en_gestion', pasos: null, atendiendo: null })
        registrarEvento(c.id, 'mensaje', `Se deshizo la presentación del ${formatoFecha(c.fechaPresentacion!)}: vuelve a Presentar${motivo.trim() ? `. ${motivo.trim()}` : ''}`, false, true)
        onListo?.('Volvió a Presentar.')
      }
      setAbierto(false)
      setMotivo('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className={compacto ? 'inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:underline' : 'inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-50'}
      >
        <Undo2 className="h-3.5 w-3.5" /> Deshacer la presentación
      </button>
    )
  }
  const sinGuardar = guardado.estado !== 'ok'
  return (
    <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50 p-2.5 text-left text-xs">
      <p className="text-orange-900">
        Vuelve a Presentar, como antes de marcarla presentada el {formatoFecha(c.fechaPresentacion)}. Si ya salió un mail a la compañía, ese mail no se puede recuperar.
      </p>
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional)" className={`${claseSelect} w-full font-normal`} />
      {error && <p className="font-semibold text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={deshacer} disabled={trabajando || sinGuardar} className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
          {trabajando ? 'Deshaciendo…' : sinGuardar ? 'Esperá a que se guarde…' : 'Deshacer'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700">
          Cancelar
        </button>
      </div>
    </div>
  )
}
