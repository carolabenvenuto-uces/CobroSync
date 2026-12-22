import { describe, expect, it } from 'vitest'
import { leerExtracto, pareceCompania, unirHojasBbva } from '../src/domain/ingresos'

// Datos inventados con la forma de las dos hojas del Excel del BBVA
const cab = ['Fecha', 'Fecha Valor', 'Concepto', 'Codigo', 'Número Documento', 'Oficina', 'Crédito', 'Débito', 'Detalle']
const cabDia = ['Fecha', 'Fecha Valor', 'Concepto', 'Codigo', 'Nro de cheque', 'Oficina', 'Crédito', 'Débito', 'Saldo Parcial']

describe('extracto del BBVA', () => {
  const hist = leerExtracto([cab, ['10-03-2026', '10-03-2026', 'DNET CREDITO NE1111111', '983', '', '587 - DATANET', '1000.50', '', 'CTE 111111          -']])
  const dia = leerExtracto([
    cabDia,
    ['10-03-2026', '10-03-2026', 'PAGO A PROVEEDORES OP.1111111', '983', '1', '587', '1000.50', '', ''],
    ['11-03-2026', '11-03-2026', 'CUPONES PRISMA 123', '214', '2', '639', '250.00', '', ''],
  ])
  it('suma lo de hoy de la hoja del día, sin repetir lo que ya trae la histórica', () => {
    expect(unirHojasBbva(hist.movimientos, dia.movimientos).map((m) => m.fecha)).toEqual(['2026-03-10', '2026-03-11'])
  })
  it('el mismo movimiento tiene la misma clave en las dos hojas', () => {
    expect(dia.movimientos[0].clave).toBe(hist.movimientos[0].clave)
  })
  it('un pago a proveedores por Datanet parece de una compañía', () => {
    expect(pareceCompania('', hist.movimientos[0].concepto)).toBe(true)
    expect(pareceCompania('', 'CUPONES PRISMA 123')).toBe(false)
  })
})
