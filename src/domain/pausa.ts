import type { Comprobante, TipoPedido } from './tipos'

/**
 * "Hay un problema" en una factura: motivo, comentario y quién lo resuelve.
 *  - La sucursal: se le pide (queda como pedido, lo ve con el motivo y el comentario).
 *  - Cobranzas o la compañía: la factura queda En pausa. Sale de Presentar y de Reclamos, no cuenta
 *    como atrasada para la sucursal (que ve solo "En revisión de Cobranzas") y se sigue en Seguimiento.
 */

export const OTRO_PROBLEMA = 'Otro'

export const MOTIVOS_PAUSA = ['Error en la plataforma de la compañía', 'Siniestro inhabilitado', 'Patente no encontrada', 'Error en la documentación', OTRO_PROBLEMA] as const

/** Lo que resuelve la sucursal (va como pedido, con su tipo). */
export const MOTIVOS_SUCURSAL: { motivo: string; tipo: TipoPedido }[] = [
  { motivo: 'Error en la factura', tipo: 'error_factura' },
  { motivo: 'Refacturar', tipo: 'refacturar' },
  { motivo: 'Falta un dato (siniestro, patente…)', tipo: 'otro' },
  { motivo: 'Documentación a corregir', tipo: 'otro' },
  { motivo: OTRO_PROBLEMA, tipo: 'otro' },
]

export const enPausa = (c: Comprobante) => !!c.pausa

/** El motivo para mostrar: con "Otro", el comentario hace de motivo. */
export function textoProblema(motivo: string, comentario: string): string {
  const nota = comentario.trim().replace(/\s+/g, ' ')
  if (motivo === OTRO_PROBLEMA) return nota
  return nota ? `${motivo}. ${nota}` : motivo
}
