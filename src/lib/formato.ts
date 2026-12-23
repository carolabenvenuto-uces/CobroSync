import type { Comprobante } from '../domain/tipos'

const pesos = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** $ 1.234.567,89 — siempre con centavos, porque hacen a la diferencia en los totales */
export function formatoPesos(valor: number): string {
  return pesos.format(valor)
}

/** $ 9,2 M — para tarjetas y ejes de gráficos (con espacios que no cortan línea) */
export function formatoPesosCorto(valor: number): string {
  const absoluto = Math.abs(valor)
  if (absoluto < 1_000_000) return `$\u00a0${Math.round(valor).toLocaleString('es-AR')}`
  const millones = (absoluto / 1_000_000).toLocaleString('es-AR', { maximumFractionDigits: 1 })
  return `${valor < 0 ? '-' : ''}$\u00a0${millones}\u00a0M`
}

/** "2026-10-31" → "31/10/26" */
export function formatoFecha(iso: string | null): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '—'
}

/** FC E 35-4570 (sin ceros a la izquierda: más corto y fácil de leer) */
export function formatoComprobante(c: Pick<Comprobante, 'tipo' | 'puntoVenta' | 'numero'>): string {
  return `${c.tipo} E ${c.puntoVenta}-${c.numero}`
}

export const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

/**
 * Un importe escrito a mano. Los decimales van con punto (1256558.65). Si también tiene coma, el último
 * signo es el decimal y el otro separa miles (1.256.558,65 o 1,256,558.65); varios puntos solos son miles.
 */
export function leerImporte(texto: string): number {
  let t = texto.replace(/[$\s]/g, '')
  const punto = t.lastIndexOf('.')
  const coma = t.lastIndexOf(',')
  if (punto >= 0 && coma >= 0) t = punto > coma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.')
  else if (coma >= 0) t = (t.match(/,/g) ?? []).length > 1 ? t.replace(/,/g, '') : t.replace(',', '.')
  else if ((t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, '')
  return Number(t)
}
