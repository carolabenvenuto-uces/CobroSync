import { describe, expect, it } from 'vitest'
import { diasHabiles } from '../src/lib/fechas'

describe('días hábiles', () => {
  it('no cuenta sábados ni domingos', () => {
    expect(diasHabiles('2026-12-18', '2026-12-21')).toBe(1) // viernes → lunes
    expect(diasHabiles('2026-12-14', '2026-12-21')).toBe(5) // una semana
    expect(diasHabiles('2026-12-19', '2026-12-20')).toBe(0) // sábado → domingo
    expect(diasHabiles('2026-12-01', '2026-12-31')).toBe(22)
  })
  it('el mismo día o una fecha anterior da 0', () => {
    expect(diasHabiles('2026-12-21', '2026-12-21')).toBe(0)
    expect(diasHabiles('2026-12-21', '2026-12-10')).toBe(0)
  })
})
