import { useState } from 'react'
import { Check, Copy, ExternalLink, X } from 'lucide-react'
import { copiarTexto } from '../lib/copiar'
import { completarEnlace, partesEnlace, separarLista, unirEnlace, unirLista } from '../lib/listas'

/**
 * Varios mails o enlaces de una compañía: cada uno en su renglón, con una cruz para quitarlo y
 * un campo para agregar otro. Se guardan juntos, separados por coma. Los enlaces llevan un nombre
 * opcional (por ejemplo "Taller" y "Repuestos"), que se escribe al agregarlo o se cambia en su renglón.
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
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [error, setError] = useState('')
  // El que se acaba de copiar (muestra el tilde un momento)
  const [copiado, setCopiado] = useState<string | null>(null)
  const copiar = (clave: string, texto: string) => {
    void copiarTexto(texto).then((ok) => {
      if (!ok) return
      setCopiado(clave)
      setTimeout(() => setCopiado((x) => (x === clave ? null : x)), 1500)
    })
  }
  const urlDe = (x: string) => (tipo === 'enlace' ? partesEnlace(x).url : x)
  const renombrar = (x: string, nombre: string) => {
    const p = partesEnlace(x)
    if (nombre.trim() === p.nombre) return
    onCambiar(unirLista(lista.map((y) => (y === x ? unirEnlace(nombre, p.url) : y))))
  }
  const agregar = () => {
    const v = tipo === 'enlace' ? completarEnlace(nuevo) : nuevo.trim()
    if (!v) return
    if (tipo === 'mail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setError('Revisar el mail: falta la @ o el dominio.')
    if (tipo === 'enlace' && !/^https?:\/\/[^\s.]+\.[^\s]+$/.test(v)) return setError('Revisar el enlace.')
    if (lista.some((x) => urlDe(x).toLowerCase() === v.toLowerCase())) return setError('Ya está en la lista.')
    onCambiar(unirLista([...lista, tipo === 'enlace' ? unirEnlace(nombreNuevo, v) : v]))
    setNuevo('')
    setNombreNuevo('')
    setError('')
  }
  return (
    <div className="text-xs font-semibold text-slate-600">
      <span className="flex items-center gap-2">
        {titulo}
        {tipo === 'mail' && lista.length > 1 && (
          <button type="button" onClick={() => copiar('*', lista.join(', '))} className="inline-flex items-center gap-1 text-[11px] font-semibold text-marca hover:underline">
            {copiado === '*' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copiado === '*' ? 'Copiados' : 'Copiar todos'}
          </button>
        )}
      </span>
      {lista.length > 0 ? (
        <ul className="mt-1 min-w-0 space-y-1">
          {lista.map((x) => (
            <li key={x} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-fondo px-2.5 py-1.5 text-sm font-normal text-noche">
              {tipo === 'enlace' ? (
                <>
                  <input
                    key={x}
                    defaultValue={partesEnlace(x).nombre}
                    onBlur={(e) => renombrar(x, e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    placeholder="Nombre"
                    aria-label="Nombre de la plataforma"
                    className="w-28 shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-sm"
                  />
                  <a href={completarEnlace(partesEnlace(x).url)} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-1 text-marca hover:underline">
                    <span className="truncate">{partesEnlace(x).url.replace(/^https?:\/\//, '')}</span> <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                </>
              ) : (
                <span className="min-w-0 flex-1 select-text truncate" title={x}>
                  {x}
                </span>
              )}
              <button
                type="button"
                onClick={() => copiar(x, urlDe(x))}
                aria-label={`Copiar ${urlDe(x)}`}
                title={copiado === x ? 'Copiado' : 'Copiar'}
                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-marca"
              >
                {copiado === x ? <Check className="h-4 w-4 text-teal-600" /> : <Copy className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onCambiar(unirLista(lista.filter((y) => y !== x)))}
                aria-label={`Quitar ${urlDe(x)}`}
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
        {tipo === 'enlace' && (
          <input
            value={nombreNuevo}
            onChange={(e) => setNombreNuevo(e.target.value)}
            placeholder="Nombre (Taller…)"
            aria-label="Nombre de la plataforma nueva"
            className="w-36 shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-noche focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/20"
          />
        )}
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
