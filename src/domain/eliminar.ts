import type { Comprobante } from './tipos'

/**
 * Por qué un comprobante NO se puede eliminar como "cargado por error" (por ejemplo, de otra empresa
 * que usa Quiter): ya tiene movimiento en CobroSync. null = se puede. Es la misma regla que el servidor.
 */
export function conMovimiento(c: Comprobante): string | null {
  if (c.fechaPresentacion) return 'ya está presentada'
  if (c.estado === 'cobrada' || c.estado === 'anulada' || c.estado === 'presentada') return `está ${c.estado}`
  if (c.documentos.some((d) => d.url || d.archivo || d.adjuntos?.length)) return 'tiene PDF subidos'
  if (c.pedidos?.length || c.reclamos.length || c.compromiso || c.pausa) return 'tiene pedidos, reclamos o está en pausa'
  if (c.tipo === 'NC' && c.ncInformada === true) return 'está vinculada a una factura'
  if (c.eventos.some((e) => e.autor !== 'Sistema')) return 'tiene movimientos en la conversación'
  return null
}

/** Todos los comprobantes (facturas y notas de crédito) con esos números pegados: "16 - 00000001", "16-2" */
export function comprobantesPorNumero(texto: string, comprobantes: Comprobante[]): { encontrados: Comprobante[]; noEncontrados: string[] } {
  const encontrados = new Map<string, Comprobante>()
  const noEncontrados: string[] = []
  for (const m of texto.matchAll(/(\d{1,5})\s*[-/ ]\s*(\d{1,8})/g)) {
    const pv = Number(m[1])
    const n = Number(m[2])
    const todos = comprobantes.filter((c) => c.puntoVenta === pv && c.numero === n)
    if (todos.length) todos.forEach((c) => encontrados.set(c.id, c))
    else noEncontrados.push(`${pv}-${n}`)
  }
  return { encontrados: [...encontrados.values()], noEncontrados: [...new Set(noEncontrados)] }
}
