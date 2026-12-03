import { useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { completarEnlace, separarLista, unirLista } from '../lib/listas'

/**
 * Varios mails o enlaces de una compañía: cada uno en su renglón, con una cruz para quitarlo y
 * un campo para agregar otro. Se guardan juntos, separados por coma.
 */
export function ListaEditable({
  titulo,
  valor,
  tipo,
  ejemplo,
  ayuda,
  onCambiar,
}: {
  titulo: string
  valor: string | undefined
  tipo: 'mail' | 'enlace'
  ejemplo: string
  ayuda?: string
  onCambiar: (v: string) => void
}) {
  const lista = separarLista(valor)
  const [nuevo, setNuevo] = useState('')
  const [error, setError] = useState('')
  const agregar = () => {
    const v = tipo === 'enlace' ? completarEnlace(nuevo) : nuevo.trim()
    if (!v) return
    if (tipo === 'mail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setError('Revisar el mail: falta la @ o el dominio.')
    if (tipo === 'enlace' && !/^https?:\/\/[^\s.]+\.[^\s]+$/.test(v)) return setError('Revisar el enlace.')
    if (lista.some((x) => x.toLowerCase() === v.toLowerCase())) return setError('Ya está en la lista.')
    onCambiar(unirLista([...lista, v]))
    setNuevo('')
    setError('')
  }
  return (
    <div className="text-xs font-semibold text-slate-600">
      {titulo}
      {lista.length > 0 ? (
        <ul className="mt-1 space-y-1">
          {lista.map((x) => (
            <li key={x} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-fondo px-2.5 py-1.5 text-sm font-normal text-noche">
              {tipo === 'enlace' ? (
                <a href={completarEnlace(x)} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-1 text-marca hover:underline">
                  <span className="truncate">{x.replace(/^https?:\/\//, '')}</span> <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate">{x}</span>
              )}
              <button
                type="button"
                onClick={() => onCambiar(unirLista(lista.filter((y) => y !== x)))}
                aria-label={`Quitar ${x}`}
                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-sem-rojo"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs font-normal text-slate-400">Sin cargar</p>
      )}
      <div className="mt-1.5 flex gap-2">
        <input
          value={nuevo}
          onChange={(e) => {
            setNuevo(e.target.value)
            setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              agregar()
            }
          }}
          type={tipo === 'mail' ? 'email' : 'url'}
          placeholder={ejemplo}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-noche focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/20"
        />
        <button type="button" onClick={agregar} disabled={!nuevo.trim()} className="shrink-0 rounded-lg border border-marca/40 px-3 text-sm font-semibold text-marca hover:bg-marca/5 disabled:opacity-40">
          Agregar
        </button>
      </div>
      {error && <p className="mt-1 text-xs font-semibold text-sem-rojo">{error}</p>}
      {ayuda && !error && <p className="mt-1 text-[11px] font-normal text-slate-500">{ayuda}</p>}
    </div>
  )
}
