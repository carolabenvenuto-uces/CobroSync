import { ExternalLink, Mail, MonitorUp, Store } from 'lucide-react'
import { enlacesDe } from '../lib/listas'
import type { Aseguradora } from '../domain/tipos'

/** Cómo se presenta la compañía, con el mismo formato en Compañías y en Ajustes → Compañías. */
export function BadgeCanal({ a }: { a: Aseguradora }) {
  const base = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold'
  if (a.presentaSucursal)
    return (
      <span className={`${base} bg-amber-50 text-amber-900`}>
        <Store className="h-3.5 w-3.5" /> La sucursal
      </span>
    )
  if (a.canal === 'ambas')
    return (
      <span className={`${base} bg-sky-50 text-sky-800`}>
        <Mail className="h-3.5 w-3.5" />
        <MonitorUp className="h-3.5 w-3.5" /> Mail y plataforma
      </span>
    )
  if (a.canal === 'portal')
    return (
      <span className={`${base} bg-violet-50 text-violet-800`}>
        <MonitorUp className="h-3.5 w-3.5" /> Plataforma
      </span>
    )
  return (
    <span className={`${base} bg-sky-50 text-sky-800`}>
      <Mail className="h-3.5 w-3.5" /> Mail
    </span>
  )
}

export const textoCanal = (a: Aseguradora) =>
  a.presentaSucursal ? 'La sucursal' : a.canal === 'portal' ? 'Plataforma' : a.canal === 'ambas' ? 'Mail y plataforma' : 'Mail'

/** Los enlaces a la plataforma, con su nombre (Taller, Repuestos…); se abren sin abrir la ficha. */
export function EnlacesPlataforma({ a }: { a: Aseguradora }) {
  const enlaces = enlacesDe(a.portalUrl)
  if (!enlaces.length) return <span className="text-xs text-slate-400">—</span>
  return (
    <span className="flex flex-wrap gap-1">
      {enlaces.map((e) => (
        <a
          key={e.url}
          href={e.url}
          target="_blank"
          rel="noreferrer"
          onClick={(ev) => ev.stopPropagation()}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-marca/30 bg-marca/5 px-2 py-0.5 text-xs font-semibold text-marca hover:bg-marca/10"
        >
          {e.nombre} <ExternalLink className="h-3 w-3" />
        </a>
      ))}
    </span>
  )
}
