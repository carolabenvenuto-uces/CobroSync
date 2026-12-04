import { describe, expect, it } from 'vitest'
import { aprobar, cambiarDatos, conOtroSiniestro, tareaDeLaSucursal, linkVistaPrevia, moverDocumento, noSePuedeMover, observar, paraRevisar } from '../src/domain/revision'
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
  it('observar con otro motivo usa el comentario', () => {
    const r = observar(factura(), 'orden', 'Otro motivo', 'Falta la hoja 2')
    expect(r.campos.documentos!.find((d) => d.tipo === 'orden')!.motivo).toBe('Falta la hoja 2')
    expect(r.evento.texto).toContain('Falta la hoja 2.')
    const s = observar(factura(), 'orden', 'Incompleto', 'falta la hoja 2')
    expect(s.campos.documentos!.find((d) => d.tipo === 'orden')!.motivo).toBe('Incompleto: falta la hoja 2')
  })
  it('un link de Drive se muestra con la vista previa', () => {
    expect(linkVistaPrevia('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=drivesdk')).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/preview')
    expect(linkVistaPrevia('blob:http://localhost/x')).toBe('blob:http://localhost/x')
  })
  it('una orden de otra factura pasa a la que corresponde y acá queda faltante (no es un rechazo)', () => {
    const origen = factura({ documentos: [{ tipo: 'factura', estado: 'ok', url: 'u1' }, { tipo: 'orden', estado: 'en_revision', url: 'u2', archivo: '21-20293 OR.pdf', subidoPor: 'Suc', fecha: '2026-11-29' }] })
    const destino = factura({ id: 'fc-2', numero: 20893, siniestro: '', fechaDrive: null, documentos: [{ tipo: 'factura', estado: 'en_revision', url: 'u3' }] })
    expect(noSePuedeMover(origen, destino, 'orden')).toBe(null)
    expect(noSePuedeMover(origen, undefined, 'orden')).toBe('No hay una factura con ese número.')
    const r = moverDocumento(origen, destino, 'orden', '2026-12-02', { u2: '21-20893 OR.pdf' })
    const enDestino = r.destino.campos.documentos!.find((d) => d.tipo === 'orden')!
    expect(enDestino.estado).toBe('en_revision')
    expect(enDestino.archivo).toBe('21-20893 OR.pdf')
    expect(r.destino.campos.fechaDrive).toBe('2026-11-29')
    const enOrigen = r.origen.campos.documentos!.find((d) => d.tipo === 'orden')!
    expect(enOrigen.estado).toBe('faltante')
    expect(r.origen.evento.tipo).toBe('mensaje')
    expect(enOrigen.url).toBe(undefined)
    // Si la otra ya tiene su orden aprobada, no
    const conOrden = factura({ id: 'fc-3', documentos: [{ tipo: 'factura', estado: 'ok' }, { tipo: 'orden', estado: 'ok' }] })
    expect(noSePuedeMover(origen, conOrden, 'orden')?.includes('ya tiene')).toBe(true)
    // Factura y orden en el mismo PDF: no se separan
    const juntas = factura({ documentos: [{ tipo: 'factura', estado: 'en_revision', url: 'u9' }, { tipo: 'orden', estado: 'en_revision', url: 'u9' }] })
    expect(noSePuedeMover(juntas, destino, 'orden')?.includes('juntas')).toBe(true)
  })
  it('corregir datos: solo lo que cambió', () => {
    expect(cambiarDatos(factura(), '103-4-339330', '')).toBe(null)
    const r = cambiarDatos(factura(), '104-4-153261', 'mho482')!
    expect(r.campos.siniestro).toBe('104-4-153261')
    expect(r.campos.patente).toBe('MHO482')
  })
  it('al corregir el siniestro cambia el nombre del PDF', () => {
    expect(conOtroSiniestro('21-20834 104-4-13705 OR.pdf', '104-4-13705', '104-4-137055')).toBe('21-20834 104-4-137055 OR.pdf')
    expect(conOtroSiniestro('21-20834 FC.pdf', '', '4500547')).toBe('21-20834 FC siniestro 4500547.pdf')
  })
  it('la sucursal tiene algo que hacer solo con un documento observado o un pedido sin responder', () => {
    expect(tareaDeLaSucursal(factura())).toBe(false)
    expect(tareaDeLaSucursal(factura({ documentos: [{ tipo: 'factura', estado: 'ok' }, { tipo: 'orden', estado: 'observado', motivo: 'Sin firma del cliente', url: 'u' }] }))).toBe(true)
    // La orden que Cobranzas pasó a otra factura (versión anterior): ya está resuelto
    expect(tareaDeLaSucursal(factura({ documentos: [{ tipo: 'factura', estado: 'ok' }, { tipo: 'orden', estado: 'observado', motivo: 'No corresponde a esta factura' }] }))).toBe(false)
    const pedido = { id: 'p', fecha: '2026-12-01', tipo: 'otro', detalle: 'x', autor: 'Carola' } as never
    expect(tareaDeLaSucursal(factura({ pedidos: [pedido] }))).toBe(true)
  })
})
