import { describe, expect, it } from 'vitest'
import { notasDelAviso } from '../src/domain/avisoNc'
import type { Comprobante } from '../src/domain/tipos'

const base = { sucursal: 'Rocamora', aseguradoraId: 'fed', documentos: [], eventos: [], estado: 'pendiente_drive', ncReferencia: null } as unknown as Comprobante
const fc = { ...base, id: 'f1', tipo: 'FC', total: 1000, fecha: '2026-12-01', anulacionInformada: { fecha: '2026-12-21', motivo: 'Error' } } as Comprobante
const nc = (x: Partial<Comprobante>) => ({ ...base, tipo: 'NC', total: -1000, fecha: '2026-12-20', ...x }) as Comprobante

describe('nota de crédito del aviso de la sucursal', () => {
  it('encuentra la NC sin vincular por importe, sucursal y compañía', () => {
    const lista = [nc({ id: 'n1' }), nc({ id: 'n2', sucursal: 'Warnes' }), nc({ id: 'n3', total: -300 }), nc({ id: 'n4', ncReferencia: 'otra' })]
    expect(notasDelAviso(fc, lista).map((n) => n.id)).toEqual(['n1'])
  })
  it('si ya hay una vinculada, muestra esa', () => {
    expect(notasDelAviso(fc, [nc({ id: 'n1' }), nc({ id: 'n5', ncReferencia: 'f1', total: -10 })]).map((n) => n.id)).toEqual(['n5'])
  })
  it('sin aviso no busca nada', () => {
    expect(notasDelAviso({ ...fc, anulacionInformada: null }, [nc({ id: 'n1' })])).toEqual([])
  })
})
