import { describe, expect, it } from 'vitest'
import { comprobantesPorNumero, conMovimiento } from '../src/domain/eliminar'
import type { Comprobante } from '../src/domain/tipos'

const c = (x: Partial<Comprobante>) =>
  ({
    id: 'a', ref: '1', tipo: 'FC', fecha: '2026-12-14', sucursal: 'Warnes', puntoVenta: 16, numero: 1, aseguradoraId: 'x', siniestro: '', patente: '', total: 10,
    fechaDrive: null, subidoPor: null, fechaPresentacion: null, vencimiento: null, fechaCobro: null, estado: 'pendiente_drive', ncReferencia: null, ncInformada: null,
    compromiso: null, reclamos: [], observaciones: '', documentos: [{ tipo: 'factura', estado: 'faltante' }], eventos: [{ fecha: '2026-12-14', autor: 'Sistema', area: 'sistema', tipo: 'aviso', texto: 'Factura cargada desde Quiter' }],
    ...x,
  }) as Comprobante

describe('eliminar cargados por error', () => {
  it('solo sin movimiento', () => {
    expect(conMovimiento(c({}))).toBeNull()
    expect(conMovimiento(c({ fechaPresentacion: '2026-12-15' }))).toBe('ya está presentada')
    expect(conMovimiento(c({ documentos: [{ tipo: 'factura', estado: 'en_revision', url: 'u' }] }))).toBe('tiene PDF subidos')
    expect(conMovimiento(c({ eventos: [{ fecha: '2026-12-15', autor: 'Melina', area: 'auditoria', tipo: 'mensaje', texto: 'hola' }] }))).toBe('tiene movimientos en la conversación')
  })
  it('encuentra la factura y la nota de crédito con el mismo número', () => {
    const r = comprobantesPorNumero('16 - 00000001\n16 - 00000002\n16 - 00000001\n99-1', [c({ id: 'f1' }), c({ id: 'n1', tipo: 'NC' }), c({ id: 'f2', numero: 2 })])
    expect(r.encontrados.map((x) => x.id).sort()).toEqual(['f1', 'f2', 'n1'])
    expect(r.noEncontrados).toEqual(['99-1'])
  })
})
