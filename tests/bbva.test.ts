import { describe, expect, it } from 'vitest'
import { cuentaIngreso, facturasParaIngreso, leerExtracto, pareceCompania, unirHojasBbva, type Ingreso } from '../src/domain/ingresos'
import type { Comprobante } from '../src/domain/tipos'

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

describe('eCheqs aceptados', () => {
  // Datos inventados con la forma del Excel de eCheqs aceptados
  const cab = ['Emitido por', 'Endosado por', 'Banco emisor', 'Fecha de emisión', 'Fecha de Pago', 'Fecha de Vencimiento', 'Monto', 'CheqID', 'N° de cheque', 'Estado', 'Tipo de Documento del Emisor', 'CMC7', 'GrupoID', 'Endosos', 'Cesiones']
  const r = leerExtracto([
    cab,
    ['COMPANIA DE PRUEBA SA', '--', 'BANCO X', '01/03/2026', '15/03/2026', '14/04/2026', '$1500.5', 'ABC123', '00000001', 'ACTIVO', '30000000001', '', '0', '', ''],
    ['OTRA SA', '--', 'BANCO X', '01/03/2026', '20/03/2026', '19/04/2026', '$200.0', 'XYZ789', '00000002', 'RECHAZADO', '30000000002', '', '0', '', ''],
  ])
  it('toma cada cheque con su emisor, la fecha en que se recibe, la de acreditación y una clave por CheqID', () => {
    expect(r.banco).toBe('eCheq')
    expect(r.movimientos).toHaveLength(1)
    expect(r.movimientos[0]).toMatchObject({ fecha: '2026-03-01', fechaAcreditacion: '2026-03-15', importe: 1500.5, cuit: '30000000001', texto: 'COMPANIA DE PRUEBA SA', clave: 'eCheq|ABC123' })
  })
})

describe('notas de crédito en un pago', () => {
  // Datos inventados
  const base = { sucursal: 'S', aseguradoraId: 'a', documentos: [], eventos: [], acreditado: null, ingresoId: null, ncReferencia: null, ncInformada: null }
  const fc = { ...base, id: 'f1', tipo: 'FC', total: 1000, estado: 'presentada' } as unknown as Comprobante
  const nc = { ...base, id: 'n1', tipo: 'NC', total: -200, estado: 'pendiente_drive' } as unknown as Comprobante
  const ingreso = { id: 'i1', aseguradoraId: 'a', importe: 700, retenciones: 100, facturas: ['f1', 'n1'], banco: 'BBVA' } as unknown as Ingreso
  it('la NC descuenta del total y el pago cierra', () => {
    const r = cuentaIngreso(ingreso, new Map([fc, nc].map((c) => [c.id, c])))
    expect(r.total).toBe(800)
    expect(r.estado).toBe('para_cobrar')
  })
  it('una factura con NC parcial cuenta por su importe original', () => {
    const conNc = { ...fc, acreditado: 300 } as Comprobante
    expect(cuentaIngreso({ ...ingreso, facturas: ['f1'], importe: 900 }, new Map([[conNc.id, conNc]])).total).toBe(1000)
  })
  it('una factura que ya estaba cobrada a mano no deja el pago conciliado', () => {
    const cobrada = { ...fc, estado: 'cobrada', fechaCobro: '2026-12-01' } as unknown as Comprobante
    expect(cuentaIngreso({ ...ingreso, facturas: ['f1'], fecha: '2026-12-20' } as Ingreso, new Map([[cobrada.id, cobrada]])).estado).not.toBe('cobrado')
    expect(cuentaIngreso({ ...ingreso, facturas: ['f1'], conciliadoEl: '2026-12-20' } as Ingreso, new Map([[cobrada.id, cobrada]])).estado).toBe('cobrado')
  })
  it('se puede elegir una NC de la compañía', () => {
    expect(facturasParaIngreso({ ...ingreso, facturas: [] }, [fc, nc]).map((c) => c.id)).toEqual(['f1', 'n1'])
  })
})
