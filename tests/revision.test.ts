import { describe, expect, it } from 'vitest'
import { aprobar, linkVistaPrevia, observar, paraRevisar } from '../src/domain/revision'
import type { Comprobante } from '../src/domain/tipos'

function factura(cambios: Partial<Comprobante> = {}): Comprobante {
  return {
    id: 'fc-1', ref: '1', tipo: 'FC', fecha: '2026-11-20', sucursal: 'Rocamora', puntoVenta: 21, numero: 20946,
    aseguradoraId: 'ceibo', siniestro: '103-4-339330', patente: '', total: 100, fechaDrive: '2026-11-21', subidoPor: 'Suc',
    fechaPresentacion: null, vencimiento: null, fechaCobro: null, estado: 'en_gestion', ncReferencia: null, ncInformada: null,
    compromiso: null, reclamos: [], observaciones: '', eventos: [],
    documentos: [
      { tipo: 'factura', estado: 'en_revision', subidoPor: 'Suc' },
      { tipo: 'orden', estado: 'en_revision', subidoPor: 'Melina' },
    ],
    ...cambios,
  }
}

describe('revisión de Cobranzas', () => {
  it('lo que subió una persona de Cobranzas lo aprueba otra (salvo la administradora)', () => {
    expect(paraRevisar(factura(), 'Melina', false)).toEqual(['factura'])
    expect(paraRevisar(factura(), 'Melina', true)).toEqual(['factura', 'orden'])
  })
  it('aprobar todo deja la fecha de aprobación; una parte, no', () => {
    const todo = aprobar(factura(), ['factura', 'orden'], '2026-12-02')
    expect(todo.campos.fechaAprobacion).toBe('2026-12-02')
    expect(todo.campos.documentos!.every((d) => d.estado === 'ok')).toBe(true)
    expect(todo.evento.texto).toBe('Documentación revisada y aprobada: lista para presentar')
    const parte = aprobar(factura(), ['factura'], '2026-12-02')
    expect(parte.campos.fechaAprobacion).toBe(undefined)
    expect(parte.evento.texto).toBe('Aprobado: factura')
  })
  it('observar devuelve el documento con el motivo', () => {
    const r = observar(factura(), 'orden', 'Sin firma del cliente')
    expect(r.campos.documentos!.find((d) => d.tipo === 'orden')!.estado).toBe('observado')
    expect(r.campos.fechaAprobacion).toBe(null)
    expect(r.evento.tipo).toBe('rechazo')
  })
  it('un link de Drive se muestra con la vista previa', () => {
    expect(linkVistaPrevia('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=drivesdk')).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/preview')
    expect(linkVistaPrevia('blob:http://localhost/x')).toBe('blob:http://localhost/x')
  })
})
