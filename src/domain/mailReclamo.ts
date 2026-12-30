import type { Aseguradora, Comprobante } from './tipos'

/**
 * El mail de reclamo de pago a una compañía, como lo manda Cobranzas: un texto de inicio, una tabla
 * con las facturas vencidas (como la planilla) y un cierre. El inicio, el cierre y el asunto se
 * cambian en Correos; los datos entre llaves se completan solos.
 */
export interface PlantillaReclamo {
  asunto: string
  inicio: string
  cierre: string
  /** con copia a (los mismos para todas las compañías) */
  cc?: string
}

export const ASUNTO_RECLAMO = 'DEUDA PENDIENTE CUENTA {compania} ({plataforma})'
export const INICIO_RECLAMO =
  'Estimados,\n\nLes escribimos por los {cantidad} comprobantes que figuran pendientes de pago, por un total de {total}; el más antiguo es del {desde}. Todos fueron presentados en tiempo y forma {via}.\n\nLes adjuntamos {adjuntos}:\n• El Excel tiene una fila por comprobante, con la fecha, el número, el siniestro, el importe, la fecha de presentación, el vencimiento, los días de atraso y los reclamos anteriores.\n• Cada PDF reúne la factura con su orden de reparación firmada, para que puedan verificarlas sin buscarlas en la plataforma.\n\nLes pedimos que en la última columna del Excel, «Comentario de la compañía», nos indiquen la situación de cada comprobante (por ejemplo: en proceso de pago y fecha estimada, u observado y el motivo) y nos lo devuelvan respondiendo este mail.'
export const CIERRE_RECLAMO =
  'De no haber observaciones, solicitamos la pronta cancelación de las facturas adeudadas.\n\nQuedamos a la espera de sus comentarios.\n\nSaludos cordiales,\nCobranzas Seguros'

/** El texto completo del mail (en Correos es un solo recuadro; se guarda en "inicio") */
export const TEXTO_RECLAMO = `${INICIO_RECLAMO}\n\n${CIERRE_RECLAMO}`

/** Lo guardado antes en dos partes (inicio y cierre) se junta en un solo texto */
export function textoDeReclamo(plantilla: Partial<PlantillaReclamo> | undefined): string {
  const inicio = plantilla?.inicio?.trim() ?? ''
  const cierre = plantilla?.cierre?.trim() ?? ''
  if (!inicio && !cierre) return TEXTO_RECLAMO
  return [inicio, cierre].filter(Boolean).join('\n\n')
}

export const DATOS_MAIL_RECLAMO: [string, string][] = [
  ['{compania}', 'La compañía, en mayúsculas (ALLIANZ)'],
  ['{plataforma}', 'La plataforma que se escribe al mandar (ORION, UTRACE)'],
  ['{cantidad}', 'Cuántas facturas se reclaman'],
  ['{total}', 'La suma de esas facturas'],
  ['{desde}', 'La fecha de la factura más vieja'],
  ['{via}', 'Por dónde se presentaron: "a través de la plataforma ORION y por correo electrónico a …"'],
  ['{adjuntos}', '"un Excel con el detalle y el PDF de cada factura junto a su orden" (o solo el Excel)'],
]

/** Las columnas del Excel que va adjunto: la última la completa la compañía */
export const COLUMNAS_EXCEL_RECLAMO = [
  'Fecha',
  'Ref.',
  'Sucursal',
  'CTE.',
  'Número',
  'Siniestro/Patente',
  'Total',
  'Presentada',
  'Vencimiento',
  'Días vencida',
  'Reclamos anteriores',
  'PDF adjunto',
  'Comentario de la compañía',
]

const ddmmaaaa = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const importe = (n: number) => {
  const [e, d] = Math.abs(n).toFixed(2).split('.')
  return `${n < 0 ? '-' : ''}$ ${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`
}
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const mails = (t: string | undefined) => (t ?? '').split(/[\s,;]+/).filter((m) => m.includes('@'))
const dias = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000)
export const ordenarPorFecha = (facturas: Comprobante[]) => [...facturas].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))

/** Una fila del Excel (el total va como número, para que puedan sumar) */
export function filaReclamo(c: Comprobante, hoy: string, conPdf: boolean): (string | number)[] {
  return [
    ddmmaaaa(c.fecha),
    c.ref || '',
    c.sucursal,
    `${c.tipo} E`,
    `${c.puntoVenta} - ${String(c.numero).padStart(8, '0')}`,
    c.siniestro || c.patente || '',
    Math.round(c.total * 100) / 100,
    ddmmaaaa(c.fechaPresentacion),
    ddmmaaaa(c.vencimiento),
    c.vencimiento ? Math.max(0, dias(c.vencimiento, hoy)) : '',
    c.reclamos.filter((r) => r.fecha).map((r) => ddmm(r.fecha)).join(', '),
    conPdf ? 'Sí' : 'No',
    '',
  ]
}

export function excelReclamo(facturas: Comprobante[], hoy: string, conPdf: Set<string>): (string | number)[][] {
  return [COLUMNAS_EXCEL_RECLAMO, ...ordenarPorFecha(facturas).map((c) => filaReclamo(c, hoy, conPdf.has(c.id)))]
}

/** "a través de la plataforma ORION y por correo electrónico a proveedores@…", según cómo se presenta */
export function viaDeReclamo(contacto: Aseguradora | undefined, plataforma: string): string {
  const p = plataforma.trim().toUpperCase()
  const porPlataforma = `a través de la plataforma${p ? ` ${p}` : ''}`
  const correo = mails(contacto?.email)
  const porMail = correo.length ? `por correo electrónico a ${correo.join(', ')}` : 'por correo electrónico'
  const canal = contacto?.canal ?? 'mail'
  if (canal === 'portal') return porPlataforma
  if (canal === 'ambas') return `${porPlataforma} y ${porMail}`
  return porMail
}

export function armarMailReclamo(
  plantilla: Partial<PlantillaReclamo> | undefined,
  facturas: Comprobante[],
  compania: Aseguradora | undefined,
  contacto: Aseguradora | undefined,
  plataforma: string,
  conPdf = true,
): { asunto: string; texto: string; html: string } {
  const ordenadas = ordenarPorFecha(facturas)
  const datos: Record<string, string> = {
    '{compania}': (compania?.nombre ?? '').toUpperCase(),
    '{plataforma}': plataforma.trim().toUpperCase(),
    '{cantidad}': String(facturas.length),
    '{total}': importe(facturas.reduce((t, c) => t + c.total, 0)),
    '{desde}': ddmmaaaa(ordenadas[0]?.fecha),
    '{via}': viaDeReclamo(contacto, plataforma),
    '{adjuntos}': conPdf ? 'un Excel con el detalle y el PDF de cada factura junto a su orden' : 'un Excel con el detalle',
  }
  const completar = (t: string) => t.replace(/\{[a-z]+\}/g, (k) => datos[k] ?? k)
  // Sin plataforma, el asunto no queda con "()" al final
  const asunto = completar(plantilla?.asunto?.trim() || ASUNTO_RECLAMO)
    .replace(/\s*\(\s*\)/g, '')
    .trim()
  // Sin PDF adjuntos, se saca la viñeta que habla de ellos
  const sinVinetaPdf = (t: string) => (conPdf ? t : t.split('\n').filter((l) => !(/^\s*[•\-*]/.test(l) && /PDF/i.test(l))).join('\n'))
  const texto = sinVinetaPdf(completar(textoDeReclamo(plantilla)))
  return { asunto, texto, html: htmlDeTexto(texto) }
}

/** El texto del mail como HTML (párrafos separados por un renglón en blanco), con todo escapado. */
export function htmlDeTexto(texto: string): string {
  return (
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#000">` +
    texto
      .split(/\n{2,}/)
      .map((x) => `<p style="margin:0 0 12px">${esc(x).replace(/\n/g, '<br>')}</p>`)
      .join('') +
    `</div>`
  )
}
