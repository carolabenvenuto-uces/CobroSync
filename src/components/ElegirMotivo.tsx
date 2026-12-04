import { claseSelect } from './ui/Estados'
import { MOTIVOS_OBSERVACION, OTRO_MOTIVO } from '../domain/semaforo'

/** Se puede observar: hay motivo y, si es "Otro motivo", un comentario que lo explique. */
export const motivoListo = (motivo: string, comentario: string) => !!motivo && (motivo !== OTRO_MOTIVO || !!comentario.trim())

/** Motivo de la observación (de la lista u otro) y un comentario para la sucursal. */
export function ElegirMotivo({
  motivo,
  comentario,
  onMotivo,
  onComentario,
  autoFocus,
}: {
  motivo: string
  comentario: string
  onMotivo: (m: string) => void
  onComentario: (c: string) => void
  autoFocus?: boolean
}) {
  return (
    <div className="space-y-2">
      <select autoFocus={autoFocus} value={motivo} onChange={(e) => onMotivo(e.target.value)} className={`${claseSelect} w-full`} aria-label="Motivo">
        <option value="" disabled>
          Seleccionar el motivo
        </option>
        {MOTIVOS_OBSERVACION.map((m) => (
          <option key={m}>{m}</option>
        ))}
        <option>{OTRO_MOTIVO}</option>
      </select>
      <textarea
        value={comentario}
        onChange={(e) => onComentario(e.target.value)}
        rows={2}
        placeholder={motivo === OTRO_MOTIVO ? 'Qué pasa con el documento (obligatorio)' : 'Comentario para la sucursal (opcional)'}
        aria-label="Comentario"
        className={`${claseSelect} w-full font-normal`}
      />
    </div>
  )
}
