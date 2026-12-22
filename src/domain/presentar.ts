import { calcularSemaforo } from './semaforo'
import type { Comprobante } from './tipos'

/**
 * Las facturas que salen en Presentar (y lo que cuenta el número del menú).
 * Solo las que tienen sus PDF en CobroSync: las de la gestión anterior (aprobadas en la planilla, sin
 * archivo acá) se presentan como siempre, salvo que se les suba el PDF desde la factura.
 */
export function paraPresentar(c: Comprobante, hoy: string): boolean {
  return (
    c.tipo === 'FC' &&
    !c.pausa &&
    // La sucursal avisó que se anula con NC: no se presenta hasta que Cobranzas lo revise
    !(c.anulacionInformada && !c.anulacionInformada.parcial) &&
    c.estado !== 'anulada' &&
    c.estado !== 'cobrada' &&
    (!!c.reenviar || (calcularSemaforo(c, hoy).etapa === 'pres_pendiente' && c.documentos.length > 0 && c.documentos.every((d) => d.url || d.archivo)))
  )
}
