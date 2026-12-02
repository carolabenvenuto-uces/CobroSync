import { useState } from 'react'
import { FileText } from 'lucide-react'
import { Card, CardTitulo } from './ui/Card'
import { nombresDePdfEnGoogle } from '../services/google'

/**
 * Administradora: los PDF que ya estaban subidos, con el número de factura y el siniestro del legajo.
 * Primero se revisa (cuántos cambiarían y ejemplos); después se corrigen. Va por tandas: puede tardar.
 */
export function NombresDePdf() {
  const [estado, setEstado] = useState<{ revisados: number; total: number; cambios: number; ejemplos: { antes: string; despues: string }[]; terminado: boolean; aplicado: boolean } | null>(null)
  const [trabajando, setTrabajando] = useState<'revisar' | 'corregir' | null>(null)
  const [error, setError] = useState('')

  async function recorrer(aplicar: boolean) {
    setTrabajando(aplicar ? 'corregir' : 'revisar')
    setError('')
    let desde = 0
    let cambios = 0
    let ejemplos: { antes: string; despues: string }[] = []
    try {
      for (;;) {
        const r = await nombresDePdfEnGoogle(desde, aplicar)
        cambios += r.cambios
        ejemplos = [...ejemplos, ...r.ejemplos].slice(0, 15)
        desde = r.siguiente
        const terminado = desde >= r.total
        setEstado({ revisados: desde, total: r.total, cambios, ejemplos, terminado, aplicado: aplicar })
        if (terminado) break
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setTrabajando(null)
    }
  }

  return (
    <Card className="mt-6">
      <CardTitulo>
        <span className="inline-flex items-center gap-2">
          <FileText className="h-4 w-4 text-marca" /> Nombres de los PDF
        </span>
      </CardTitulo>
      <p className="-mt-2 mb-3 text-xs text-slate-600">
        Los PDF que ya estaban subidos toman el número de factura y el siniestro del legajo, en el Drive y en CobroSync. Los que comparten varias facturas del siniestro mantienen el número.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!!trabajando}
          onClick={() => void recorrer(false)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {trabajando === 'revisar' ? 'Revisando…' : 'Revisar'}
        </button>
        {estado && !estado.aplicado && estado.terminado && estado.cambios > 0 && (
          <button
            type="button"
            disabled={!!trabajando}
            onClick={() => void recorrer(true)}
            className="rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50"
          >
            {trabajando === 'corregir' ? 'Corrigiendo…' : `Corregir ${estado.cambios}`}
          </button>
        )}
        {estado && (
          <span className="text-sm text-slate-600">
            {estado.revisados} de {estado.total} revisados · {estado.cambios} {estado.aplicado ? 'corregidos' : 'para corregir'}
          </span>
        )}
      </div>
      {trabajando && <p className="mt-2 text-xs text-slate-500">Puede tardar varios minutos. No cierres la página.</p>}
      {error && <p className="mt-2 text-xs font-semibold text-red-800">{error}</p>}
      {estado && estado.ejemplos.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs">
          {estado.ejemplos.map((x) => (
            <li key={x.antes + x.despues} className="grid gap-x-2 sm:grid-cols-2">
              <span className="truncate text-slate-500 line-through">{x.antes}</span>
              <span className="truncate font-semibold">{x.despues}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
