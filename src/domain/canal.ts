import type { Aseguradora, Comprobante } from './tipos'
import { separarLista } from '../lib/listas'

/** Por dónde va una factura: por mail, por la plataforma, o cualquiera de las dos (se elige al presentar). */
export type Via = 'mail' | 'portal' | 'ambas'

/** Comienzos de siniestro cargados en la ficha ("2, 30" → ["2", "30"]). */
export const prefijos = (texto: string | undefined) => separarLista(texto).map((p) => p.trim()).filter(Boolean)

const empiezaCon = (siniestro: string, lista: string[]) => {
  const s = siniestro.trim()
  return !!s && lista.some((p) => s.startsWith(p))
}

/**
 * El siniestro "de verdad" para decidir por dónde va: si la compañía tiene un largo cargado, los
 * últimos N dígitos del número (La Segunda pone delante sucursal, año y ceros:
 * 010120260002950082 → 2950082). Sin largo, el número tal como está.
 */
export function siniestroCorto(a: Pick<Aseguradora, 'largoSiniestro'> | undefined, siniestro: string | undefined): string {
  const s = (siniestro ?? '').trim()
  const largo = Number(a?.largoSiniestro) || 0
  if (!largo) return s
  const digitos = s.replace(/\D/g, '')
  return digitos.length > largo ? digitos.slice(-largo) : digitos
}

/**
 * La vía de una factura según cómo está definida su compañía en Ajustes → Compañías.
 * Si la compañía recibe por las dos, se mira cómo empieza el siniestro; si no coincide con
 * ninguna regla, quedan las dos opciones.
 */
export function viaDe(a: Aseguradora | undefined, c: Pick<Comprobante, 'siniestro'> & { viaElegida?: Comprobante['viaElegida'] }): Via {
  if (!a || !a.canal || a.canal === 'mail') return 'mail'
  if (a.canal === 'portal') return 'portal'
  // Elegida en Revisar mirando la orden (La Caja: por mail o por CLAIMS)
  if (a.viaPorOrden && c.viaElegida) return c.viaElegida
  const s = siniestroCorto(a, c.siniestro)
  if (empiezaCon(s, prefijos(a.siniestrosPorMail))) return 'mail'
  if (empiezaCon(s, prefijos(a.siniestrosPorPlataforma))) return 'portal'
  return 'ambas'
}

/** La compañía va por mail o por plataforma según la orden: en Revisar hay que elegir. */
export const seEligeLaVia = (a: Aseguradora | undefined) => !!a && a.canal === 'ambas' && !!a.viaPorOrden

export const NOMBRE_VIA: Record<Via, string> = { mail: 'Por mail', portal: 'Por su plataforma', ambas: 'Por mail y plataforma' }

/** Cómo se presenta la compañía, para mostrar en la tabla y en el Excel. */
export const nombreCanal = (a: Aseguradora | undefined) =>
  a?.canal === 'portal' ? 'Plataforma' : a?.canal === 'ambas' ? 'Mail y plataforma' : 'Mail'

/**
 * Otras plataformas donde también se presenta a la compañía (Ajustes → Compañías): otras fichas de
 * Compañías, por ejemplo Iutrace para Allianz. De esa ficha salen sus mails y su enlace.
 */
export const otrasPlataformas = (a: Aseguradora | undefined, aseguradoras: Aseguradora[]): Aseguradora[] =>
  separarLista(a?.otrasPlataformas)
    .map((id) => aseguradoras.find((x) => x.id === id))
    .filter((x): x is Aseguradora => !!x && x.id !== a?.id)

/** La otra plataforma elegida en Revisar para esta factura (si sigue cargada en la compañía). */
export function plataformaDe(a: Aseguradora | undefined, c: Pick<Comprobante, 'presentarEn'>, aseguradoras: Aseguradora[]): Aseguradora | undefined {
  return c.presentarEn ? otrasPlataformas(a, aseguradoras).find((p) => p.id === c.presentarEn) : undefined
}

/**
 * A quién se le presenta y se le reclama una factura: su compañía o, si se eligió, la otra plataforma
 * ("Allianz · Iutrace"). La factura sigue siendo de la compañía.
 */
export function destinoDe(c: Pick<Comprobante, 'aseguradoraId' | 'presentarEn'>, aseguradoras: Aseguradora[]) {
  const compania = aseguradoras.find((a) => a.id === c.aseguradoraId)
  const plataforma = plataformaDe(compania, c, aseguradoras)
  return {
    clave: plataforma ? `${c.aseguradoraId}|${plataforma.id}` : c.aseguradoraId,
    nombre: plataforma ? `${compania?.nombre ?? c.aseguradoraId} · ${plataforma.nombre}` : (compania?.nombre ?? c.aseguradoraId),
    compania,
    plataforma,
    /** a quién se le escribe: la plataforma si la hay */
    contacto: plataforma ?? compania,
    /** para la conversación: "Iutrace (Allianz)" */
    enTexto: plataforma ? `${plataforma.nombre} (${compania?.nombre ?? c.aseguradoraId})` : (compania?.nombre ?? c.aseguradoraId),
  }
}

/**
 * Para los totales por compañía: las que van por otra plataforma quedan en una fila aparte
 * ("Allianz · Iutrace"), con los datos de la compañía.
 */
export function separarPorPlataforma<T extends Pick<Comprobante, 'aseguradoraId' | 'presentarEn'>>(comprobantes: T[], aseguradoras: Aseguradora[]) {
  const extra = new Map<string, Aseguradora>()
  const lista = comprobantes.map((c) => {
    const d = destinoDe(c, aseguradoras)
    if (!d.plataforma || !d.compania) return c
    if (!extra.has(d.clave)) extra.set(d.clave, { ...d.compania, id: d.clave, nombre: d.nombre })
    return { ...c, aseguradoraId: d.clave }
  })
  return { comprobantes: lista, aseguradoras: [...aseguradoras, ...extra.values()] }
}
