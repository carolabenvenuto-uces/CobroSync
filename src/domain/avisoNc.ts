import type { Comprobante } from './tipos'
import { esNotaTotal } from '../services/erp'

/**
 * Las notas de crédito de Quiter que pueden ser la del aviso: la ya vinculada a esta factura o,
 * si no, las sin vincular de la misma sucursal y compañía por el importe avisado.
 */
export function notasDelAviso(f: Comprobante, comprobantes: Comprobante[]): Comprobante[] {
  const aviso = f.anulacionInformada
  if (!aviso) return []
  const vinculadas = comprobantes.filter((n) => n.tipo === 'NC' && n.ncReferencia === f.id)
  if (vinculadas.length) return vinculadas
  return comprobantes
    .filter((n) => n.tipo === 'NC' && !n.ncReferencia && n.sucursal === f.sucursal && n.aseguradoraId === f.aseguradoraId)
    .filter((n) => {
      const importe = Math.abs(n.total)
      return aviso.parcial && aviso.importe ? Math.abs(importe - aviso.importe) <= Math.max(1, aviso.importe * 0.02) : esNotaTotal(importe, f)
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
}
