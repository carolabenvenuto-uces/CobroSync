import { documentosDelLegajo, NOMBRE_DOCUMENTO } from './semaforo'
import type { Comprobante, Documento, TipoDocumento } from './tipos'

/**
 * Revisión de la documentación por Cobranzas: lo mismo desde el legajo y desde "Revisar".
 */

/** Los documentos de la factura (una nota de crédito tiene uno solo: su PDF, guardado como "factura"). */
export function documentosDe(c: Comprobante): Documento[] {
  return c.tipo === 'NC' ? [c.documentos.find((d) => d.tipo === 'factura') ?? { tipo: 'factura', estado: 'faltante' }] : documentosDelLegajo(c.documentos)
}

export function nombreDocumento(c: Comprobante, tipo: TipoDocumento): string {
  return c.tipo === 'NC' ? (tipo === 'factura' ? 'Nota de crédito' : 'Orden firmada') : NOMBRE_DOCUMENTO[tipo]
}

/** Lo que escaneó una persona de Cobranzas lo aprueba otra; la administradora sí puede aprobar lo suyo. */
export function loSubioQuienRevisa(d: Documento, usuario: string, administradora: boolean): boolean {
  return !administradora && d.estado === 'en_revision' && d.subidoPor === usuario
}

/** Los documentos que esta persona puede revisar ahora. */
export function paraRevisar(c: Comprobante, usuario: string, administradora: boolean): TipoDocumento[] {
  return documentosDe(c)
    .filter((d) => d.estado === 'en_revision' && !loSubioQuienRevisa(d, usuario, administradora))
    .map((d) => d.tipo)
}

export interface CambioDeRevision {
  campos: Partial<Comprobante>
  evento: { tipo: 'mensaje' | 'rechazo'; texto: string }
}

export function aprobar(c: Comprobante, tipos: TipoDocumento[], hoy: string): CambioDeRevision {
  const documentos = documentosDe(c)
  const todos = documentos.every((d) => d.estado === 'ok' || tipos.includes(d.tipo))
  return {
    campos: {
      documentos: documentos.map((d): Documento => (tipos.includes(d.tipo) ? { ...d, estado: 'ok', motivo: undefined } : d)),
      // La fecha que va a la columna "Drive" de la planilla: cuando Cobranzas aprueba todo
      ...(todos ? { fechaAprobacion: hoy } : {}),
    },
    evento: {
      tipo: 'mensaje',
      texto:
        c.tipo === 'NC'
          ? 'PDF de la nota de crédito aprobado'
          : todos
            ? 'Documentación revisada y aprobada: lista para presentar'
            : `Aprobado: ${tipos.map((t) => nombreDocumento(c, t).toLowerCase()).join(', ')}`,
    },
  }
}

export function observar(c: Comprobante, tipo: TipoDocumento, motivo: string): CambioDeRevision {
  return {
    campos: {
      documentos: documentosDe(c).map((d): Documento => (d.tipo === tipo ? { ...d, estado: 'observado', motivo } : d)),
      fechaAprobacion: null,
    },
    evento: { tipo: 'rechazo', texto: `Observado: ${nombreDocumento(c, tipo).toLowerCase()} (${motivo.toLowerCase()}). Por favor, volver a subir.` },
  }
}

/** El link para ver el PDF adentro de la página (con Drive, la vista previa). */
export function linkVistaPrevia(url: string): string {
  const id = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([-\w]{20,})/)?.[1]
  return id ? `https://drive.google.com/file/d/${id}/preview` : url
}
