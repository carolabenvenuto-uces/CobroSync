import { documentosDelLegajo, NOMBRE_DOCUMENTO, OTRO_MOTIVO } from './semaforo'
import type { Comprobante, Documento, TipoDocumento } from './tipos'
import { limpiarSiniestro } from './siniestros'
import { formatoComprobante } from '../lib/formato'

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
  evento: { tipo: 'mensaje' | 'rechazo' | 'subida'; texto: string }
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

export function observar(c: Comprobante, tipo: TipoDocumento, motivoElegido: string, comentario = ''): CambioDeRevision {
  const nota = comentario.trim().replace(/\s+/g, ' ')
  // "Otro motivo": el motivo es lo que se escribió
  const otro = motivoElegido === OTRO_MOTIVO
  const motivo = otro ? nota : nota ? `${motivoElegido}: ${nota}` : motivoElegido
  const doc = nombreDocumento(c, tipo).toLowerCase()
  const texto = otro
    ? `Observado: ${doc}. ${conPunto(nota)} Por favor, volver a subir.`
    : `Observado: ${doc} (${motivoElegido.toLowerCase()}).${nota ? ` ${conPunto(nota)}` : ''} Por favor, volver a subir.`
  return {
    campos: {
      documentos: documentosDe(c).map((d): Documento => (d.tipo === tipo ? { ...d, estado: 'observado', motivo } : d)),
      fechaAprobacion: null,
    },
    evento: { tipo: 'rechazo', texto },
  }
}

const conPunto = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`)

/** El link para ver el PDF adentro de la página (con Drive, la vista previa). */
export function linkVistaPrevia(url: string): string {
  const id = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([-\w]{20,})/)?.[1]
  return id ? `https://drive.google.com/file/d/${id}/preview` : url
}

/** Cobranzas corrige o completa el siniestro y la patente (null si no cambió nada). */
export function cambiarDatos(c: Comprobante, siniestroTexto: string, patenteTexto: string): CambioDeRevision | null {
  const siniestro = limpiarSiniestro(siniestroTexto)
  const patente = patenteTexto.trim().toUpperCase()
  const campos: Partial<Comprobante> = {}
  if (siniestro !== c.siniestro) campos.siniestro = siniestro
  if (patente !== c.patente) campos.patente = patente
  if (!Object.keys(campos).length) return null
  const texto = [campos.siniestro !== undefined && `Siniestro: ${siniestro || 'sin dato'}`, campos.patente !== undefined && `Patente: ${patente || 'sin dato'}`]
    .filter(Boolean)
    .join(' · ')
  return { campos, evento: { tipo: 'mensaje', texto } }
}

/** ¿Se puede pasar este documento a esa factura? (devuelve el motivo si no) */
export function noSePuedeMover(origen: Comprobante, destino: Comprobante | undefined, tipo: TipoDocumento): string | null {
  if (!destino) return 'No hay una factura con ese número.'
  if (destino.id === origen.id) return 'Es la misma factura.'
  if (destino.tipo !== origen.tipo) return 'Tiene que ser del mismo tipo (factura o nota de crédito).'
  const doc = documentosDe(origen).find((d) => d.tipo === tipo)
  if (doc?.url && documentosDe(origen).some((d) => d.tipo !== tipo && d.url === doc.url))
    return 'Este PDF tiene la factura y la orden juntas: no se puede pasar una sola.'
  if (destino.estado === 'cobrada' || destino.estado === 'anulada') return `La ${formatoComprobante(destino)} ya está ${destino.estado}.`
  const actual = documentosDe(destino).find((d) => d.tipo === tipo)
  if (actual && actual.estado !== 'faltante' && actual.estado !== 'observado')
    return `La ${formatoComprobante(destino)} ya tiene ${nombreDocumento(destino, tipo).toLowerCase()} (${actual.estado === 'ok' ? 'aprobada' : 'para revisar'}).`
  return null
}

/**
 * La sucursal tipeó mal el número y el documento quedó en otra factura: pasa a la que corresponde,
 * para revisar. En la de origen queda como faltante: ya está resuelto, no es un rechazo (no le avisa a la sucursal;
 * lo que falta se ve en Mis facturas).
 * `archivos`: los nombres nuevos que devolvió el Drive (si se movieron).
 */
export function moverDocumento(
  origen: Comprobante,
  destino: Comprobante,
  tipo: TipoDocumento,
  hoy: string,
  archivos: Record<string, string> = {},
): { origen: CambioDeRevision; destino: CambioDeRevision } {
  const doc = documentosDe(origen).find((d) => d.tipo === tipo)!
  const nombre = (url: string | undefined, archivo: string) => (url && archivos[url]) || archivo
  const movido: Documento = {
    ...doc,
    estado: 'en_revision',
    motivo: undefined,
    archivo: nombre(doc.url, doc.archivo ?? ''),
    adjuntos: doc.adjuntos?.map((a) => ({ ...a, archivo: nombre(a.url, a.archivo) })),
    fecha: doc.fecha ?? hoy,
  }
  const docNombre = nombreDocumento(origen, tipo).toLowerCase()
  const documentosDestino = documentosDe(destino).map((d) => (d.tipo === tipo ? movido : d))
  return {
    origen: {
      campos: {
        documentos: documentosDe(origen).map((d): Documento => (d.tipo === tipo ? { tipo, estado: 'faltante' } : d)),
        fechaAprobacion: null,
      },
      evento: { tipo: 'mensaje', texto: `Cobranzas pasó ${docNombre} a la ${formatoComprobante(destino)}: no correspondía a esta factura` },
    },
    destino: {
      campos: {
        documentos: documentosDestino,
        ...(destino.fechaDrive ? {} : { fechaDrive: doc.fecha ?? hoy, subidoPor: doc.subidoPor ?? null }),
        ...(destino.estado === 'pendiente_drive' ? { estado: 'en_gestion' as const } : {}),
      },
      evento: { tipo: 'subida', texto: `Cobranzas pasó acá ${docNombre} que se había subido en la ${formatoComprobante(origen)}` },
    },
  }
}

/** El nombre de un PDF con el siniestro corregido (la misma regla que conOtroSiniestro_ del servidor). */
export function conOtroSiniestro(nombre: string, viejo: string, nuevo: string): string {
  const ext = nombre.match(/\.[a-z0-9]+$/i)?.[0] ?? ''
  let base = nombre.slice(0, nombre.length - ext.length)
  viejo = viejo.trim()
  nuevo = nuevo.trim()
  if (viejo && base.includes(viejo)) base = base.split(viejo).join(nuevo)
  else if (/ siniestro .*$/i.test(base)) base = base.replace(/ siniestro .*$/i, nuevo ? ` siniestro ${nuevo}` : '')
  else if (nuevo) base = `${base} siniestro ${nuevo}`
  return base.replace(/\s{2,}/g, ' ').trim() + ext
}

/**
 * ¿La sucursal tiene algo que hacer en esta factura? Un documento observado (por Cobranzas o por la
 * compañía) o un pedido de Cobranzas sin responder. Las notificaciones de rechazos y pedidos se muestran
 * solo mientras eso siga pendiente: si ya está resuelto, no avisan.
 */
export function tareaDeLaSucursal(c: Comprobante): boolean {
  return documentosDe(c).some((d) => d.estado === 'observado') || (c.pedidos ?? []).some((p) => !p.cerrado && !p.respuesta)
}
