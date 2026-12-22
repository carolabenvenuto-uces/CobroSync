import { formatoComprobante, formatoPesos } from '../lib/formato'
import type { Aseguradora, Comprobante } from './tipos'
import { siniestroCorto } from './canal'

/**
 * El mail con el que se presenta cada factura a la compañía. El asunto y el texto se cambian en
 * Ajustes; los datos van entre llaves. Un dato vacío (por ejemplo, sin patente) saca su parte del
 * asunto y su renglón del texto. La misma regla está en el servidor (armarMailPresentacion_).
 */
export const DATOS_MAIL_PRESENTACION = [
  ['{factura}', 'Número de la factura (FC E 21-20834)'],
  ['{siniestro}', 'Siniestro'],
  ['{patente}', 'Patente'],
  ['{importe}', 'Total de la factura'],
  ['{compania}', 'Razón social de la compañía'],
  ['{envio}', '"Se envía para su liquidación" o, si se reenvía, "Se reenvía la documentación de"'],
] as const

export const ASUNTO_PRESENTACION = 'Factura {factura} · Siniestro {siniestro} · Patente {patente} · {compania}'
export const TEXTO_PRESENTACION =
  'Buenos días:\n\n{envio} la siguiente factura, con la orden de reparación o repuestos firmada por el cliente:\n\nFactura: {factura}\nSiniestro: {siniestro}\nPatente: {patente}\nImporte: {importe}\n\nQuedamos a disposición por cualquier consulta.\nSaludos,\nCobranzas Seguros'

export function armarMailPresentacion(
  plantilla: { asunto?: string; texto?: string } | undefined,
  c: Comprobante,
  compania: Aseguradora | undefined,
  plataforma = '',
): { asunto: string; texto: string } {
  const valores: Record<string, string> = {
    '{factura}': formatoComprobante(c),
    '{siniestro}': c.siniestro || '',
    '{patente}': c.patente || '',
    '{importe}': formatoPesos(c.total),
    '{compania}': compania?.razonSocial || compania?.nombre || '',
    '{envio}': c.reenviar ? 'Se reenvía la documentación de' : 'Se envía para su liquidación',
    '{plataforma}': plataforma.trim(),
  }
  const vacio = (t: string) => Object.entries(valores).some(([k, v]) => !v && t.includes(k))
  const poner = (t: string) => Object.entries(valores).reduce((r, [k, v]) => r.split(k).join(v), t)
  const asunto = (plantilla?.asunto?.trim() || ASUNTO_PRESENTACION)
    .split(' · ')
    .filter((p) => !vacio(p))
    .map(poner)
    .join(' · ')
  const texto = (plantilla?.texto?.trim() || TEXTO_PRESENTACION)
    .split('\n')
    .filter((l) => !vacio(l))
    .map(poner)
    .join('\n')
  return { asunto: `${c.reenviar ? 'Reenvío de documentación · ' : ''}${asunto}`, texto }
}

/** Mail cuando el siniestro no está habilitado en la plataforma (Zurich en Grant, por ejemplo). */
export const DATOS_MAIL_SINIESTRO = [...DATOS_MAIL_PRESENTACION.filter(([k]) => k !== '{envio}'), ['{plataforma}', 'Plataforma donde no figura el siniestro (se completa al enviar)']] as const
export const ASUNTO_SINIESTRO = 'Siniestro {siniestro} no habilitado en {plataforma}'
export const TEXTO_SINIESTRO =
  'Buenos días,\n\nLes escribimos porque el siniestro {siniestro} no figura habilitado en la plataforma {plataforma}, por lo que no podemos cargar la factura que adjuntamos.\n\nPor favor, informarnos cómo proceder.\n\nSaludos,\nCobranzas Seguros'

const ASUNTO_SINIESTRO_ANTERIOR = 'Siniestro {siniestro} no habilitado en la plataforma'
const TEXTO_SINIESTRO_ANTERIOR = 'Buenos días,\n\nMe comunico por la falta del siniestro {siniestro} en su plataforma. Por favor, informarnos cómo proceder.\n\nSaludos,\nCobranzas Seguros'

export function armarMailSiniestro(plantilla: { asunto?: string; texto?: string } | undefined, c: Comprobante, compania: Aseguradora | undefined, plataforma = '') {
  // El siniestro como lo conoce la compañía (sin el prefijo largo, si tiene un largo cargado)
  const conCorto = { ...c, siniestro: siniestroCorto(compania, c.siniestro), reenviar: null } as Comprobante
  // Si quedó guardado el texto de antes (sin la plataforma), va el nuevo
  const asunto = plantilla?.asunto?.trim() === ASUNTO_SINIESTRO_ANTERIOR ? '' : plantilla?.asunto?.trim()
  const texto = plantilla?.texto?.trim() === TEXTO_SINIESTRO_ANTERIOR ? '' : plantilla?.texto?.trim()
  return armarMailPresentacion({ asunto: asunto || ASUNTO_SINIESTRO, texto: texto || TEXTO_SINIESTRO }, conCorto, compania, plataforma)
}
