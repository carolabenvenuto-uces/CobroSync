import { describe, expect, it } from 'vitest'
import { armarMailReclamo, filaReclamo, viaDeReclamo } from '../src/domain/mailReclamo'
import type { Aseguradora, Comprobante } from '../src/domain/tipos'

const fc = (x: Partial<Comprobante>) =>
  ({ tipo: 'FC', fecha: '2026-02-18', ref: '7124537', sucursal: 'Triunvirato', puntoVenta: 19, numero: 14471, siniestro: '42501817355', patente: '', total: 22911.74, reclamos: [], ...x }) as Comprobante
const allianz = { id: 'a', nombre: 'Allianz', email: 'proveedores@allianz.com.ar', plazoPagoDias: 30, canal: 'ambas' } as Aseguradora

describe('mail de reclamo', () => {
  it('arma la fila como la planilla', () => {
    const f = filaReclamo(fc({ reclamos: [{ fecha: '2026-07-03', medio: 'mail', autor: '', nota: '' }] }), 'Allianz', 'orion')
    expect(f).toEqual(['18-02-26', '7124537', 'Triunvirato', 'FC E', '19 - 00014471', 'Allianz', '42501817355', '22.911,74', 'Vencida', 'ORION. RECLAMADO 03/07'])
  })
  it('asunto, desde la factura más vieja y por dónde se presentó', () => {
    const m = armarMailReclamo(undefined, [fc({}), fc({ fecha: '2026-01-16', numero: 16166 })], allianz, allianz, 'ORION')
    expect(m.asunto).toBe('DEUDA PENDIENTE CUENTA ALLIANZ (ORION)')
    expect(m.texto).toContain('desde el 16/01/2026')
    expect(m.texto).toContain('a través de la plataforma ORION y por correo electrónico a proveedores@allianz.com.ar')
    expect(m.html.indexOf('00016166')).toBeLessThan(m.html.indexOf('00014471'))
  })
  it('sin plataforma, el asunto no queda con paréntesis vacíos', () => {
    expect(armarMailReclamo(undefined, [fc({})], allianz, { ...allianz, canal: 'mail' }, '').asunto).toBe('DEUDA PENDIENTE CUENTA ALLIANZ')
    expect(viaDeReclamo({ ...allianz, canal: 'portal' }, 'utrace')).toBe('a través de la plataforma UTRACE')
  })
  it('escapa lo que va en el HTML', () => {
    expect(armarMailReclamo(undefined, [fc({ sucursal: '<b>x</b>' })], allianz, allianz, '').html).not.toContain('<b>x</b>')
  })
})
