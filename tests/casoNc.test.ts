import { describe, expect, it } from 'vitest'
import { resolverCaso } from '../src/domain/casoNc'
import type { Comprobante } from '../src/domain/tipos'

// Datos inventados
const base = { sucursal: 'Rocamora', aseguradoraId: 'x', documentos: [], eventos: [], estado: 'pendiente_drive', acreditado: null, fechaPresentacion: null } as unknown as Comprobante
const original = { ...base, id: 'f1', tipo: 'FC', puntoVenta: 21, numero: 1, total: 1000, fecha: '2026-12-01', documentos: [{ tipo: 'orden', estado: 'aprobado', url: 'u' }] } as unknown as Comprobante
const nueva = { ...base, id: 'f2', tipo: 'FC', puntoVenta: 21, numero: 2, total: 1010, fecha: '2026-12-10' } as unknown as Comprobante
const nc = { ...base, id: 'n1', tipo: 'NC', puntoVenta: 21, numero: 3, total: -1000, fecha: '2026-12-09' } as unknown as Comprobante
const de = (r: ReturnType<typeof resolverCaso>, id: string) => r.find((x) => x.id === id)?.campos

describe('caso de nota de crédito', () => {
  it('cruzar: la nueva queda anulada y se anota la diferencia', () => {
    const r = resolverCaso({ nc, original, nueva, resolucion: 'cruzar', hoy: '2026-12-22', autor: 'A', usarOrdenDeLaOriginal: true })
    expect(de(r, 'n1')).toMatchObject({ ncReferencia: 'f2', ncFacturaOriginal: 'f1', ncRefactura: 'f2', ncResolucion: 'cruzar', ncDiferencia: 10 })
    expect(de(r, 'f2')).toMatchObject({ estado: 'anulada' })
    expect(de(r, 'f2')?.documentos?.[0]).toMatchObject({ tipo: 'orden', url: 'u' })
    expect(de(r, 'f1')?.estado).toBeUndefined()
  })
  it('presentar la NC: anula la factura que la motivó', () => {
    const r = resolverCaso({ nc, original, resolucion: 'presentar_nc', hoy: '2026-12-22', autor: 'A' })
    expect(de(r, 'f1')).toMatchObject({ estado: 'anulada' })
    expect(de(r, 'n1')).toMatchObject({ ncReferencia: 'f1', ncRefactura: null })
  })
  it('presentar las dos: la NC descuenta de la nueva', () => {
    const r = resolverCaso({ nc, original, nueva, resolucion: 'presentar_ambas', hoy: '2026-12-22', autor: 'A' })
    expect(de(r, 'f2')).toMatchObject({ acreditado: 1000 })
  })
})
