import { describe, expect, it } from 'vitest'
import { armarMailReclamo, excelReclamo, filaReclamo, viaDeReclamo } from '../src/domain/mailReclamo'
import type { Aseguradora, Comprobante } from '../src/domain/tipos'

const fc = (x: Partial<Comprobante>) =>
  ({
    id: 'a',
    tipo: 'FC',
    fecha: '2026-02-18',
    ref: '7124537',
    sucursal: 'Triunvirato',
    puntoVenta: 19,
    numero: 14471,
    siniestro: '42501817355',
    patente: '',
    total: 22911.74,
    fechaPresentacion: '2026-02-20',
    vencimiento: '2026-03-22',
    reclamos: [],
    ...x,
  }) as Comprobante
const allianz = { id: 'a', nombre: 'Allianz', email: 'proveedores@allianz.com.ar', plazoPagoDias: 30, canal: 'ambas' } as Aseguradora

describe('mail de reclamo', () => {
  it('arma la fila del Excel', () => {
    const f = filaReclamo(fc({ reclamos: [{ fecha: '2026-07-03', medio: 'mail', autor: '', nota: '' }] }), '2026-04-01', true)
    expect(f).toEqual(['18/02/2026', '7124537', 'Triunvirato', 'FC E', '19 - 00014471', '42501817355', 22911.74, '20/02/2026', '22/03/2026', 10, '03/07', 'Sí', ''])
  })
  it('el Excel va de la más vieja a la más nueva, con el encabezado', () => {
    const filas = excelReclamo([fc({ id: 'b' }), fc({ id: 'c', fecha: '2026-01-16', numero: 16166 })], '2026-04-01', new Set(['b']))
    expect(filas[0].at(-1)).toBe('Comentario de la compañía')
    expect(filas[1][4]).toBe('19 - 00016166')
    expect(filas[1][11]).toBe('No')
    expect(filas[2][11]).toBe('Sí')
  })
  it('asunto, cantidad, total, desde y por dónde se presentó', () => {
    const m = armarMailReclamo(undefined, [fc({}), fc({ fecha: '2026-01-16', numero: 16166, total: 1000 })], allianz, allianz, 'ORION')
    expect(m.asunto).toBe('DEUDA PENDIENTE CUENTA ALLIANZ (ORION)')
    expect(m.texto).toContain('los 2 comprobantes que figuran pendientes de pago, por un total de $ 23.911,74; el más antiguo es del 16/01/2026')
    expect(m.texto).toContain('a través de la plataforma ORION y por correo electrónico a proveedores@allianz.com.ar')
    expect(m.texto).toContain('un Excel con el detalle y el PDF de cada factura')
    expect(armarMailReclamo(undefined, [fc({})], allianz, allianz, 'ORION', false).texto).not.toContain('PDF')
  })
  it('sin plataforma, el asunto no queda con paréntesis vacíos', () => {
    expect(armarMailReclamo(undefined, [fc({})], allianz, { ...allianz, canal: 'mail' }, '').asunto).toBe('DEUDA PENDIENTE CUENTA ALLIANZ')
    expect(viaDeReclamo({ ...allianz, canal: 'portal' }, 'utrace')).toBe('a través de la plataforma UTRACE')
  })
  it('escapa lo que va en el HTML', () => {
    expect(armarMailReclamo({ inicio: '<b>x</b>' }, [fc({})], allianz, allianz, '').html).not.toContain('<b>x</b>')
  })
  it('lo guardado en dos partes se junta en un solo texto', () => {
    expect(armarMailReclamo({ inicio: 'Hola', cierre: 'Chau' }, [fc({})], allianz, allianz, '').texto).toBe('Hola\n\nChau')
    expect(armarMailReclamo({ inicio: 'Solo esto', cierre: '' }, [fc({})], allianz, allianz, '').texto).toBe('Solo esto')
  })
})
