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
}

export const ASUNTO_RECLAMO = 'DEUDA PENDIENTE CUENTA {compania} ({plataforma})'
export const INICIO_RECLAMO =
  'Estimados,\n\nLes solicito la revisión urgente de los comprobantes pendientes de pago desde el {desde}. Los mismos fueron presentados en tiempo y forma {via}.'
export const CIERRE_RECLAMO =
  'Agradecería que me informen el motivo por el cual no han sido abonados hasta la fecha, con el fin de identificar si algún caso requiere una gestión particular. De no existir inconvenientes adicionales, solicito la pronta cancelación de las facturas adeudadas.\n\nQuedo a la espera de sus comentarios.\n\nAtentamente,\nCobranzas Seguros'

export const DATOS_MAIL_RECLAMO: [string, string][] = [
  ['{compania}', 'La compañía, en mayúsculas (ALLIANZ)'],
  ['{plataforma}', 'La plataforma que se escribe al mandar (ORION, UTRACE)'],
  ['{desde}', 'La fecha de la factura más vieja de la lista'],
  ['{via}', 'Por dónde se presentaron: "a través de la plataforma ORION y por correo electrónico a …"'],
  ['{cantidad}', 'Cuántas facturas van en la tabla'],
]

export const COLUMNAS_RECLAMO = ['Fecha', 'Ref.', 'Sucursal', 'CTE.', 'Número', 'Compañía', 'Siniestro/Patente', 'Total CTE.', 'Estado', 'Observaciones']

const ddmmaa = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(2, 4)}` : '')
const ddmmaaaa = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const importe = (n: number) => {
  const [e, d] = Math.abs(n).toFixed(2).split('.')
  return `${n < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`
}
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const mails = (t: string | undefined) => (t ?? '').split(/[\s,;]+/).filter((m) => m.includes('@'))

/** Una fila de la tabla: igual que en la planilla (las observaciones llevan la plataforma y los reclamos anteriores) */
export function filaReclamo(c: Comprobante, compania: string, plataforma: string): string[] {
  const reclamados = c.reclamos.filter((r) => r.fecha).map((r) => `RECLAMADO ${ddmm(r.fecha)}`)
  return [
    ddmmaa(c.fecha),
    c.ref || '',
    c.sucursal,
    `${c.tipo} E`,
    `${c.puntoVenta} - ${String(c.numero).padStart(8, '0')}`,
    compania,
    c.siniestro || c.patente || '',
    importe(c.total),
    'Vencida',
    [plataforma.trim().toUpperCase(), ...reclamados].filter(Boolean).join('. '),
  ]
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
): { asunto: string; texto: string; html: string } {
  const nombre = (compania?.nombre ?? '').toUpperCase()
  const ordenadas = [...facturas].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))
  const p = plataforma.trim().toUpperCase()
  const datos: Record<string, string> = {
    '{compania}': nombre,
    '{plataforma}': p,
    '{desde}': ddmmaaaa(ordenadas[0]?.fecha),
    '{via}': viaDeReclamo(contacto, plataforma),
    '{cantidad}': String(facturas.length),
  }
  const completar = (t: string) => t.replace(/\{[a-z]+\}/g, (k) => datos[k] ?? k)
  // Sin plataforma, el asunto no queda con "()" al final
  const asunto = completar(plantilla?.asunto?.trim() || ASUNTO_RECLAMO)
    .replace(/\s*\(\s*\)/g, '')
    .trim()
  const inicio = completar(plantilla?.inicio?.trim() || INICIO_RECLAMO)
  const cierre = completar(plantilla?.cierre?.trim() || CIERRE_RECLAMO)
  const filas = ordenadas.map((c) => filaReclamo(c, compania?.nombre ?? '', plataforma))

  const texto = `${inicio}\n\n${[COLUMNAS_RECLAMO, ...filas].map((f) => f.join(' | ')).join('\n')}\n\n${cierre}`

  const parrafos = (t: string) => t.split(/\n{2,}/).map((x) => `<p style="margin:0 0 12px">${esc(x).replace(/\n/g, '<br>')}</p>`).join('')
  const celda = 'border:1px solid #9e9e9e;padding:3px 6px;white-space:nowrap'
  const derecha = [7]
  const centro = [0, 1, 2, 3, 4, 5, 6, 8]
  const color: Record<number, string> = { 3: '#e2efd9', 5: '#fff2cc', 8: '#fbd5b5' }
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#000">` +
    parrafos(inicio) +
    `<table style="border-collapse:collapse;font-size:12px;margin:4px 0 16px">` +
    `<tr>${COLUMNAS_RECLAMO.map((t, i) => `<th style="${celda};background:#d9d2e9;${i === 9 ? 'min-width:280px' : ''}">${esc(t)}</th>`).join('')}</tr>` +
    filas
      .map(
        (f) =>
          `<tr>${f
            .map((v, i) => `<td style="${celda};text-align:${derecha.includes(i) ? 'right' : centro.includes(i) ? 'center' : 'left'}${color[i] ? `;background:${color[i]}` : ''}">${esc(v)}</td>`)
            .join('')}</tr>`,
      )
      .join('') +
    `</table>` +
    parrafos(cierre) +
    `</div>`
  return { asunto, texto, html }
}
