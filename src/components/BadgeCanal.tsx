import type { ReactNode } from 'react'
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

/** Lo que se puede cambiar desde una celda: se abre la ficha solo con ese dato. */
export type DatoCompania = 'canal' | 'enlaces' | 'acceso' | 'email' | 'reclamos' | 'tolerancia' | 'plazo' | 'cuit'

export const TITULO_DATO: Record<DatoCompania, string> = {
  canal: 'Cómo se presenta',
  enlaces: 'Plataformas',
  acceso: 'Acceso a la plataforma',
  email: 'Mails para presentar',
  reclamos: 'Mails para reclamos',
  tolerancia: 'Tolerancia para reclamar',
  plazo: 'Plazo de pago',
  cuit: 'CUIT',
}

/** Celda que, al tocarla, abre solo ese dato para completarlo (no toda la ficha). */
export function CeldaQueAbre({ onAbrir, children }: { onAbrir: () => void; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      title="Cambiar"
      onClick={(e) => {
        e.stopPropagation()
        onAbrir()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.stopPropagation()
          onAbrir()
        }
      }}
      className="-mx-1 cursor-pointer rounded px-1 py-0.5 hover:bg-marca/5"
    >
      {children}
    </div>
  )
}

/** Columna Acceso: el usuario (la contraseña no se muestra en la tabla). */
export function TextoAcceso({ a }: { a: Aseguradora }) {
  let otros = 0
  try {
    otros = (JSON.parse(a.otrosAccesos || '[]') as unknown[]).length
  } catch {
    otros = 0
  }
  return a.usuarioPlataforma || a.clavePlataforma || otros ? (
    <span className="whitespace-nowrap text-xs text-slate-700">
      {a.usuarioPlataforma || 'Cargado'}
      {otros > 0 && <span className="text-slate-400"> +{otros}</span>}
    </span>
  ) : (
    <span className="text-xs text-slate-400">—</span>
  )
}

/** Celda que no abre nada (solo se mira, por ejemplo la cantidad de facturas). */
export function CeldaQuieta({ children }: { children: ReactNode }) {
  return <div onClick={(e) => e.stopPropagation()} className="cursor-default">{children}</div>
}
