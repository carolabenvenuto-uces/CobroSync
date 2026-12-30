/**
 * Importes de una factura. Siempre se usa el importe original: una nota de crédito parcial NO cambia
 * lo que vale la factura (queda anotada en "acreditado" y se muestra como aviso). Si la compañía la
 * descuenta, se ve en el pago (se marca la NC).
 *
 * - saldo: lo que falta cobrar = el total (0 si está cobrada o anulada)
 * - cobrado: lo que efectivamente pagó la compañía (si no se indicó, el total)
 */
import type { Comprobante } from './tipos'

export function saldoFactura(c: Comprobante): number {
  if (c.tipo !== 'FC' || c.estado === 'anulada' || c.estado === 'cobrada') return 0
  return c.total
}

/** Lo que queda por cobrar aunque la factura ya esté cobrada o anulada (para mostrar en la ficha). */
export function saldoSinCobro(c: Comprobante): number {
  return c.total
}

export function importeCobrado(c: Comprobante): number {
  if (c.estado !== 'cobrada') return 0
  // Para los totales: si no se anotó otro importe, lo cobrado es la factura menos sus NC parciales
  return c.importeCobrado ?? restoSinNotas(c)
}

/**
 * Importe que una nota de crédito TOTAL debería tener para esta factura. Las percepciones no se
 * acreditan: si se conocen (vienen de Quiter) se restan; si no, se devuelve null.
 */
export function importeAcreditable(c: Comprobante): number | null {
  return c.percepciones !== undefined && c.percepciones !== null ? c.total - c.percepciones : null
}

/**
 * Solo para vincular notas de crédito: lo que todavía no anuló otra NC (total − lo ya acreditado).
 * Sirve para saber si una NC nueva anula la factura entera. No es lo que vale la factura.
 */
export function restoSinNotas(c: Comprobante): number {
  return c.total - (c.acreditado ?? 0)
}

/**
 * Para los totales del sector (pendiente, vencido, previsto): la factura sin cobrar menos sus NC
 * parciales, para que "Pendiente = Facturado + NC − Cobrado" siga cerrando. En cada factura se
 * muestra siempre el importe original.
 */
export function saldoNeto(c: Comprobante): number {
  return saldoFactura(c) ? restoSinNotas(c) : 0
}
