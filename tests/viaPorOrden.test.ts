import { describe, expect, it } from 'vitest'
import { seEligeLaVia, viaDe } from '../src/domain/canal'
import type { Aseguradora } from '../src/domain/tipos'

const caja = { id: 'caja', nombre: 'La Caja', email: '', plazoPagoDias: 30, canal: 'ambas', viaPorOrden: true } as Aseguradora
const allianz = { id: 'allianz', nombre: 'Allianz', email: '', plazoPagoDias: 30, canal: 'ambas' } as Aseguradora

describe('mail o plataforma según la orden (La Caja)', () => {
  it('la vía elegida en Revisar decide; sin elegir, quedan las dos', () => {
    expect(seEligeLaVia(caja)).toBe(true)
    expect(viaDe(caja, { siniestro: '1', viaElegida: 'portal' })).toBe('portal')
    expect(viaDe(caja, { siniestro: '1', viaElegida: 'mail' })).toBe('mail')
    expect(viaDe(caja, { siniestro: '1' })).toBe('ambas')
  })
  it('en las que van por las dos (Allianz), la vía elegida no cambia nada', () => {
    expect(seEligeLaVia(allianz)).toBe(false)
    expect(viaDe(allianz, { siniestro: '1', viaElegida: 'mail' })).toBe('ambas')
  })
})
