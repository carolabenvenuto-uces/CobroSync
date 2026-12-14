/**
 * Reglas del semáforo operativo.
 *
 * Etapas, con el vocabulario de la planilla de control:
 *  Doc. pendiente → falta documentación y la sucursal está dentro de su plazo (ver plazos.ts)
 *  Doc. atrasada  → falta documentación y pasó el plazo (D. Pend. atrasada)
 *  Doc. observada → Cobranzas observó un documento (ilegible, sin firma…)
 *  En revisión    → la sucursal subió todo y Cobranzas tiene que tildarlo
 *  Pres. pendiente→ legajo completo, falta presentarlo (P. Pend.)
 *  Al día         → presentada y todavía no venció
 *  Vencida        → presentada, vencida y sin cobrar: hay que reclamar
 *  Cobrado · No aplica (NC y anuladas)
 *
 * Estas reglas son conocimiento del negocio: por eso viven acá, separadas de las
 * pantallas, y tienen sus propios tests (tests/semaforo.test.ts).
 */
import { diffDias } from '../lib/fechas'
import { esMipyme, laPresentaLaSucursal, plazoSucursal } from './plazos'
import type {
  ColorSemaforo,
  Comprobante,
  Documento,
  EstadoDocumento,
  Etapa,
  Responsable,
  TipoDocumento,
} from './tipos'
import { NOMBRE_PEDIDO } from './pedidos'

// Los días que tiene la sucursal (10, o 5 para MiPyME) están en ./plazos y se cambian en Ajustes

export const DOCUMENTOS_REQUERIDOS: TipoDocumento[] = ['factura', 'orden']

export const NOMBRE_DOCUMENTO: Record<TipoDocumento, string> = {
  factura: 'Factura',
  orden: 'Orden firmada',
}

export const NOMBRE_ESTADO_DOCUMENTO: Record<EstadoDocumento, string> = {
  faltante: 'Falta',
  en_revision: 'Para revisar',
  ok: 'Aprobado',
  observado: 'Observado',
}

/** Motivos con los que Cobranzas puede observar un documento. */
export const MOTIVOS_OBSERVACION = ['Ilegible o cortado', 'Sin firma del cliente', 'No corresponde a esta factura', 'Incompleto'] as const
/** Cuando ningún motivo de la lista corresponde: se explica con un comentario */
export const OTRO_MOTIVO = 'Otro motivo'

export interface ResultadoSemaforo {
  color: ColorSemaforo
  etapa: Etapa
  /** de quién depende que avance (null si ya está cerrado) */
  responsable: Responsable | null
  /** explicación en palabras: qué bloquea el legajo o en qué etapa está */
  detalle: string[]
}

/** Devuelve el documento de cada tipo requerido; si no existe, lo da por faltante. */
export function documentosDelLegajo(documentos: Documento[]): Documento[] {
  // Datos de antes tenían la firma como documento aparte: ya no se pide (va en la orden)
  documentos = documentos.filter((d) => DOCUMENTOS_REQUERIDOS.includes(d.tipo))
  return DOCUMENTOS_REQUERIDOS.map((tipo): Documento => {
    const d = documentos.find((x) => x.tipo === tipo)
    // Un documento que Cobranzas pasó a otra factura (versión anterior: quedaba observado y sin archivo): falta
    if (d && d.estado === 'observado' && !d.url && !d.archivo && d.motivo === 'No corresponde a esta factura') return { tipo, estado: 'faltante' }
    return d ?? { tipo, estado: 'faltante' }
  })
}

function textoProblema(d: Documento): string {
  if (d.estado === 'faltante') return `Falta ${NOMBRE_DOCUMENTO[d.tipo].toLowerCase()}`
  if (d.estado === 'observado') return `${NOMBRE_DOCUMENTO[d.tipo]}: ${(d.motivo ?? 'observado').toLowerCase()}`
  return `${NOMBRE_DOCUMENTO[d.tipo]}: ${NOMBRE_ESTADO_DOCUMENTO[d.estado].toLowerCase()}`
}

export function calcularSemaforo(c: Comprobante, fechaCorte: string): ResultadoSemaforo {
  if (c.tipo === 'NC') {
    // El PDF de la NC: si está subido, lo revisa Cobranzas; si se observó, lo vuelve a subir la sucursal
    const pdf = c.documentos.find((d) => d.tipo === 'factura')
    if (pdf?.estado === 'en_revision') return { color: 'amarillo', etapa: 'en_revision', responsable: 'auditoria', detalle: ['Para revisar: PDF de la nota de crédito'] }
    if (pdf?.estado === 'observado') return { color: 'rojo', etapa: 'doc_observada', responsable: 'sucursal', detalle: [`PDF de la nota de crédito: ${(pdf.motivo ?? 'observado').toLowerCase()}`] }
    return { color: 'neutro', etapa: 'nota_credito', responsable: null, detalle: ['Nota de crédito'] }
  }
  if (c.estado === 'anulada') {
    return { color: 'neutro', etapa: 'no_aplica', responsable: null, detalle: ['Factura anulada con nota de crédito'] }
  }
  if (c.estado === 'cobrada') return { color: 'verde', etapa: 'cobrado', responsable: null, detalle: ['Cobrada'] }
  // La sucursal avisó que se anula toda la factura: ya no se le pide documentación; Cobranzas confirma
  // (una NC parcial no frena nada: la factura sigue vigente por su saldo)
  if (c.anulacionInformada && !c.anulacionInformada.parcial) {
    return {
      color: 'neutro',
      etapa: 'no_aplica',
      responsable: 'auditoria',
      detalle: [`La sucursal informó que se anula con nota de crédito: ${c.anulacionInformada.motivo}`],
    }
  }

  // En pausa sin presentar: lo resuelve Cobranzas (la sucursal ve solo "en revisión", sin el detalle).
  // Ya presentada, sigue como al día o vencida, pero no se reclama mientras está en pausa.
  if (c.pausa && c.fechaPresentacion === null) {
    return { color: 'amarillo', etapa: 'en_revision', responsable: 'auditoria', detalle: ['En revisión de Cobranzas'] }
  }

  // La presenta la sucursal (RDA): no se pide documentación; le toca hasta que marque que la presentó,
  // con el mismo plazo. Después sigue como cualquier otra (al día, vencida, cobrada)
  if (laPresentaLaSucursal(c.aseguradoraId) && c.fechaPresentacion === null) {
    const plazo = plazoSucursal(c)
    const tipo = esMipyme(c) ? ' · MiPyME' : ''
    const diasRda = diffDias(c.fecha, fechaCorte)
    return diasRda > plazo
      ? { color: 'rojo', etapa: 'doc_atrasada', responsable: 'sucursal', detalle: [`La presenta la sucursal: ${diasRda} días desde la factura sin presentar (plazo ${plazo}${tipo})`] }
      : { color: 'amarillo', etapa: 'doc_pendiente', responsable: 'sucursal', detalle: [`La presenta la sucursal: todavía no se presentó (día ${diasRda} de ${plazo}${tipo})`] }
  }

  // Facturas anteriores a CobroSync: no se pide documentación (está en el Drive de la empresa).
  // Si ya se presentaron, siguen por presentación y cobro como cualquier otra.
  // (en las que presenta la sucursal, la documentación es opcional: no frena nada)
  const documentos = laPresentaLaSucursal(c.aseguradoraId) ? [] : documentosDelLegajo(c.documentos)
  const conProblemas = documentos.filter((d) => d.estado === 'observado')
  const faltantes = documentos.filter((d) => d.estado === 'faltante')
  const paraRevisar = documentos.filter((d) => d.estado === 'en_revision')
  const dias = diffDias(c.fecha, fechaCorte)

  // Un pedido de Cobranzas a la sucursal ("Hay un problema" → pedido) frena la presentación: le toca a la
  // sucursal hasta que responda, y después a Cobranzas, que lo cierra. Ya presentada, no frena nada.
  const pedidos = c.fechaPresentacion === null ? (c.pedidos ?? []).filter((p) => !p.cerrado) : []
  const sinResponder = pedidos.filter((p) => !p.respuesta)
  if (sinResponder.length > 0) {
    return {
      color: 'rojo',
      etapa: 'doc_observada',
      responsable: 'sucursal',
      detalle: [...sinResponder.map((p) => `Pedido a la sucursal: ${NOMBRE_PEDIDO[p.tipo]}${p.detalle ? ` — ${p.detalle}` : ''}`), ...conProblemas.map(textoProblema)],
    }
  }
  if (pedidos.length > 0 && conProblemas.length === 0) {
    return { color: 'amarillo', etapa: 'en_revision', responsable: 'auditoria', detalle: ['La sucursal respondió el pedido: falta cerrarlo'] }
  }

  // Un documento observado por Cobranzas bloquea siempre: la sucursal tiene que reemplazarlo.
  if (conProblemas.length > 0) {
    return {
      color: 'rojo',
      etapa: 'doc_observada',
      responsable: 'sucursal',
      detalle: [...conProblemas, ...faltantes].map(textoProblema),
    }
  }

  // Faltan documentos: la sucursal tiene su plazo desde la emisión de la factura (más corto si es MiPyME).
  if (faltantes.length > 0) {
    const plazo = plazoSucursal(c)
    const tipo = esMipyme(c) ? ' · MiPyME' : ''
    const encabezado =
      c.fechaDrive === null ? 'La sucursal todavía no subió el legajo' : 'La sucursal subió el legajo incompleto'
    if (dias > plazo) {
      return {
        color: 'rojo',
        etapa: 'doc_atrasada',
        responsable: 'sucursal',
        detalle: [`${encabezado}: ${dias} días desde la factura (plazo ${plazo}${tipo})`, ...faltantes.map(textoProblema)],
      }
    }
    return {
      color: 'amarillo',
      etapa: 'doc_pendiente',
      responsable: 'sucursal',
      detalle: [`${encabezado} (día ${dias} de ${plazo}${tipo})`, ...faltantes.map(textoProblema)],
    }
  }

  // La sucursal subió todo: Cobranzas revisa y tilda cada documento.
  if (paraRevisar.length > 0) {
    return {
      color: 'amarillo',
      etapa: 'en_revision',
      responsable: 'auditoria',
      detalle: [`Para revisar: ${paraRevisar.map((d) => NOMBRE_DOCUMENTO[d.tipo].toLowerCase()).join(', ')}`],
    }
  }

  if (c.fechaPresentacion === null) {
    return {
      color: 'amarillo',
      etapa: 'pres_pendiente',
      responsable: 'auditoria',
      detalle: ['Legajo completo: falta presentarlo a la compañía'],
    }
  }
  if (c.vencimiento !== null && c.vencimiento < fechaCorte) {
    const diasVencida = diffDias(c.vencimiento, fechaCorte)
    return {
      color: 'rojo',
      etapa: 'vencida',
      responsable: 'compania',
      detalle: [
        `Vencida hace ${diasVencida} días sin cobrar`,
        c.reclamos.length === 0 ? 'Todavía no se reclamó' : `Reclamada ${c.reclamos.length} ${c.reclamos.length === 1 ? 'vez' : 'veces'}`,
      ],
    }
  }
  return {
    color: 'amarillo',
    etapa: 'al_dia',
    responsable: 'compania',
    detalle: [c.vencimiento ? `Presentada: vence el ${c.vencimiento.split('-').reverse().join('/')}` : 'Presentada: esperando el pago'],
  }
}

/** Una factura presentada cuyo vencimiento ya pasó y todavía no se cobró. */
export function estaVencido(c: Comprobante, fechaCorte: string): boolean {
  return c.tipo === 'FC' && c.estado === 'presentada' && c.vencimiento !== null && c.vencimiento < fechaCorte
}

/** Solo se puede presentar un legajo completo que todavía no se presentó. */
export function puedePresentarse(c: Comprobante, fechaCorte: string): boolean {
  return calcularSemaforo(c, fechaCorte).etapa === 'pres_pendiente'
}

/** Etapas en las que la factura espera algo de la sucursal. */
export const ETAPAS_SUCURSAL = ['doc_pendiente', 'doc_atrasada', 'doc_observada'] as const

/**
 * Los grupos de las tarjetas del Resumen. Al tocar una tarjeta se abre el Detalle de facturas
 * con ese grupo (y se pueden sumar todos los filtros de la tabla).
 */
export const GRUPOS_SALDO = {
  pendiente: 'Pendiente de cobro',
  sin_presentar: 'Sin presentar',
  al_dia: 'Al día',
  vencido: 'Vencido',
} as const
export type GrupoSaldo = keyof typeof GRUPOS_SALDO

const ETAPAS_SIN_PRESENTAR: Etapa[] = ['doc_pendiente', 'doc_atrasada', 'doc_observada', 'en_revision', 'pres_pendiente']

export function enGrupo(grupo: GrupoSaldo, etapa: Etapa, saldo: number): boolean {
  if (saldo <= 0) return false
  if (grupo === 'sin_presentar') return ETAPAS_SIN_PRESENTAR.includes(etapa)
  if (grupo === 'al_dia') return etapa === 'al_dia'
  if (grupo === 'vencido') return etapa === 'vencida'
  return true
}
