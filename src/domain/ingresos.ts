import type { Aseguradora, Comprobante } from './tipos'
import { separarLista } from '../lib/listas'

/**
 * Ingresos a los bancos: los pagos de las compañías, leídos de los extractos del BBVA (.xls) y del
 * Galicia (.xlsx). Es la plata que entró de verdad (ya sin las retenciones ni las percepciones que
 * descuenta la compañía). Cada pago se une a las facturas que paga; cuando llegan las retenciones
 * y la cuenta cierra, esas facturas pasan a cobradas con la fecha del pago.
 */

export type Banco = 'BBVA' | 'Galicia' | 'eCheq' | 'Esperado'

export interface MovimientoBanco {
  /** para no cargar dos veces el mismo movimiento */
  clave: string
  banco: Banco
  fecha: string
  importe: number
  /** quién paga, como lo escribe el banco (por ejemplo "FEDERACION PATRO") */
  texto: string
  cuit: string
  referencia: string
  concepto: string
  /** compañía reconocida ('' = sin identificar) */
  aseguradoraId: string
  /** eCheq: la fecha de pago del cheque (desde ese día se puede depositar); la fecha es cuando se recibió */
  fechaAcreditacion?: string
}

export interface Ingreso extends MovimientoBanco {
  id: string
  /** ids de las facturas que paga */
  facturas: string[]
  /** retenciones que mandó la compañía (null = todavía no llegaron): el total */
  retenciones: number | null
  /** cuándo se concilió (se tocó "Conciliar"); vacío = todavía no */
  conciliadoEl?: string | null
  /** las mismas, por impuesto */
  retencionesDetalle?: Partial<Record<TipoRetencion, number>> | null
  descartado: boolean
  cargadoPor?: string
  cargadoEl?: string
  notas: string
}

const normal = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const soloDigitos = (t: string | undefined | null) => (t ?? '').replace(/\D/g, '')

function fechaIso(t: string): string {
  const m = t.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : ''
}

function importe(t: string): number {
  const s = (t ?? '').replace(/[$\s]/g, '')
  if (!s) return 0
  // "1.234,56" (argentino) o "1234.56"
  const n = /,\d{1,2}$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s.replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

/** El nombre de quien paga en el "Detalle" del BBVA (sin cuentas, CUIT ni números). */
function nombreBbva(detalle: string): string {
  const partes = detalle
    .replace(/\bCUIT\s*\d{11}\b/gi, ' ')
    .replace(/PAGO A PROVEED\.?/gi, ' ')
    .split(/\s{2,}/)
    .map((x) => x.trim())
    .filter((x) => x && !/^(CTE|NRO|CTA|DEPOSITANTE)\b/i.test(x) && !/^[\d\-/. $]+$/.test(x))
  return partes[0] ?? ''
}

function columnas(cabecera: string[]) {
  const n = cabecera.map((x) => normal(x ?? ''))
  return (...nombres: string[]) => n.findIndex((x) => nombres.some((y) => x === normal(y)))
}

/** Lee las filas de un extracto (BBVA o Galicia) y devuelve solo los créditos. */
export function leerExtracto(filas: string[][]): { banco: Banco; movimientos: Omit<MovimientoBanco, 'aseguradoraId'>[] } {
  const iGalicia = filas.findIndex((f) => f.some((x) => normal(x ?? '') === 'LEYENDAS ADICIONALES 1') && f.some((x) => normal(x ?? '') === 'CREDITOS'))
  // eCheqs aceptados (BBVA): cada cheque con su emisor y CUIT; cuenta como cobro el día de pago
  const iEcheq = filas.findIndex((f) => f.some((x) => normal(x ?? '') === 'CHEQID') && f.some((x) => normal(x ?? '') === 'EMITIDO POR'))
  const iBbva = filas.findIndex((f) => f.some((x) => normal(x ?? '') === 'FECHA VALOR') && f.some((x) => normal(x ?? '') === 'CREDITO'))
  const vistos = new Map<string, number>()
  const conClave = (m: Omit<MovimientoBanco, 'aseguradoraId' | 'clave'>, codigo = '') => {
    // BBVA: el mismo movimiento figura distinto en "Movimientos del Día" y al otro día en "Históricos"
    // (el concepto se acorta, cambia el número de documento): la clave usa solo fecha, importe y código
    const base = m.banco === 'BBVA' ? `BBVA|${m.fecha}|${m.importe.toFixed(2)}|${codigo.trim()}` : `${m.banco}|${m.fecha}|${m.importe.toFixed(2)}|${m.referencia}|${m.texto}`
    const n = vistos.get(base) ?? 0
    vistos.set(base, n + 1)
    return { ...m, clave: `${base}|${n}` }
  }

  if (iEcheq >= 0) {
    const n = filas[iEcheq].map((x) => normal(x ?? ''))
    const col = (...nombres: string[]) => n.findIndex((x) => nombres.some((y) => x.startsWith(normal(y))))
    const [cEmisor, cEmision, cPago, cMonto, cId, cNro, cEstado, cCuit] = [
      col('Emitido por'), col('Fecha de emisi'), col('Fecha de Pago'), col('Monto'), col('CheqID'), n.findIndex((x) => x.endsWith('DE CHEQUE')), col('Estado'), col('Tipo de Documento del Emisor', 'CUIT'),
    ]
    const movimientos = filas
      .slice(iEcheq + 1)
      .filter((f) => (f[cId] ?? '').trim() && importe(f[cMonto]) > 0 && fechaIso(f[cPago] ?? '') && !/RECHAZ|ANUL|REPUDI/i.test(f[cEstado] ?? ''))
      .map((f) => {
        const cuit = soloDigitos(f[cCuit])
        const nro = (f[cNro] ?? '').trim()
        return {
          banco: 'eCheq' as const,
          // La factura queda cobrada el día que se recibe el cheque (el archivo trae la fecha de emisión);
          // se puede depositar desde su fecha de pago (y hasta 30 días después)
          fecha: fechaIso(f[cEmision] ?? '') || fechaIso(f[cPago]),
          fechaAcreditacion: fechaIso(f[cPago]),
          importe: importe(f[cMonto]),
          texto: (f[cEmisor] ?? '').trim(),
          cuit: cuit.length === 11 ? cuit : '',
          referencia: `eCheq ${nro} ${(f[cId] ?? '').trim()}`.trim(),
          concepto: `eCheq ${nro}${fechaIso(f[cEmision] ?? '') ? ` emitido el ${(f[cEmision] ?? '').trim()}` : ''}`,
          // El CheqID es único: el mismo cheque no se repite aunque se suba el archivo muchas veces
          clave: `eCheq|${(f[cId] ?? '').trim()}`,
        }
      })
    return { banco: 'eCheq', movimientos }
  }
  if (iGalicia >= 0) {
    const col = columnas(filas[iGalicia])
    const [cFecha, cDesc, cCred, cComp, cTerm, cL1, cL2, cL3] = [
      col('Fecha'), col('Descripción'), col('Créditos'), col('Número de Comprobante'), col('Número de Terminal'),
      col('Leyendas Adicionales 1'), col('Leyendas Adicionales 2'), col('Leyendas Adicionales 3'),
    ]
    const movimientos = filas
      .slice(iGalicia + 1)
      .filter((f) => importe(f[cCred]) > 0 && fechaIso(f[cFecha] ?? ''))
      .map((f) => {
        const cuit = soloDigitos(f[cL2])
        return conClave({
          banco: 'Galicia',
          fecha: fechaIso(f[cFecha]),
          importe: importe(f[cCred]),
          texto: (f[cL1] ?? '').trim(),
          cuit: cuit.length === 11 ? cuit : '',
          referencia: [f[cComp], f[cTerm], f[cL3]].map((x) => (x ?? '').trim()).filter(Boolean).join(' '),
          concepto: (f[cDesc] ?? '').trim(),
        })
      })
    return { banco: 'Galicia', movimientos }
  }
  if (iBbva >= 0) {
    const col = columnas(filas[iBbva])
    const [cFecha, cConc, cCod, cDoc, cCred, cDet] = [col('Fecha'), col('Concepto'), col('Codigo', 'Código'), col('Número Documento', 'Nro de cheque'), col('Crédito'), col('Detalle')]
    const movimientos = filas
      .slice(iBbva + 1)
      .filter((f) => importe(f[cCred]) > 0 && fechaIso(f[cFecha] ?? ''))
      .map((f) => {
        const concepto = (f[cConc] ?? '').trim()
        const detalle = cDet >= 0 ? f[cDet] ?? '' : ''
        const cuit = detalle.match(/CUIT\s*(\d{11})/i)?.[1] ?? concepto.match(/COEL\s+(\d{11})/i)?.[1] ?? ''
        return conClave(
          {
            banco: 'BBVA',
            fecha: fechaIso(f[cFecha]),
            importe: importe(f[cCred]),
            texto: nombreBbva(detalle),
            cuit,
            referencia: [concepto, f[cCod], f[cDoc]].map((x) => (x ?? '').trim()).filter(Boolean).join(' '),
            concepto,
          },
          f[cCod] ?? '',
        )
      })
    return { banco: 'BBVA', movimientos }
  }
  throw new Error('No reconozco el archivo: tiene que ser el Excel de movimientos del BBVA o del Galicia, o el de eCheqs aceptados, como lo baja el banco.')
}

/** La compañía de un movimiento: por CUIT, por cómo figura en el banco (aprendido) o por la razón social. */
export function reconocer(m: { cuit: string; texto: string }, aseguradoras: Aseguradora[]): string {
  if (m.cuit) {
    const porCuit = aseguradoras.find((a) => soloDigitos(a.cuit) === m.cuit)
    if (porCuit) return porCuit.id
  }
  const t = normal(m.texto)
  if (!t) return ''
  const porAlias = aseguradoras.find((a) => separarLista(a.nombresBanco).some((x) => normal(x) === t))
  if (porAlias) return porAlias.id
  if (t.length >= 8) {
    const porRazon = aseguradoras.find((a) => {
      const r = normal(a.razonSocial ?? '')
      return r.length >= 8 && (r.startsWith(t) || t.startsWith(r))
    })
    if (porRazon) return porRazon.id
  }
  return ''
}

/**
 * Un crédito sin compañía reconocida que igual parece de una aseguradora: por el nombre, o porque es un
 * pago a proveedores por Datanet (el BBVA no trae en el Excel quién lo manda; se elige a mano).
 */
export const pareceCompania = (texto: string, concepto = '') =>
  /SEGUR|ASEGUR|\bCIA\b|COMPA[NÑ]|COOP|MUTUAL|PATRON/.test(normal(texto)) || /^(DNET CREDITO|PAGO A PROVEED)/.test(normal(concepto))

/**
 * El Excel del BBVA trae dos hojas: "Movimientos Históricos" (hasta ayer, con el detalle) y "Movimientos
 * del Día" (hoy). Se usan las dos: de la del día, solo lo posterior a lo que ya trae la histórica.
 */
export function unirHojasBbva(historicos: Omit<MovimientoBanco, 'aseguradoraId'>[], delDia: Omit<MovimientoBanco, 'aseguradoraId'>[]): Omit<MovimientoBanco, 'aseguradoraId'>[] {
  const ultima = historicos.reduce((u, m) => (m.fecha > u ? m.fecha : u), '')
  return [...historicos, ...delDia.filter((m) => m.fecha > ultima)]
}

/** Las retenciones que suelen mandar las compañías, cada una con su certificado. */
export const TIPOS_RETENCION = [
  ['ganancias', 'Ganancias'],
  ['iibb', 'Ingresos Brutos'],
  ['suss', 'SUSS (contribuciones)'],
  ['iva', 'IVA'],
  ['otras', 'Otras'],
] as const
export type TipoRetencion = (typeof TIPOS_RETENCION)[number][0]

/** El total de las retenciones por impuesto (null si no se cargó ninguna). */
export function sumaRetenciones(d: Partial<Record<TipoRetencion, number>> | null | undefined): number | null {
  const valores = Object.values(d ?? {}).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  return valores.length ? Math.round(valores.reduce((t, v) => t + v, 0) * 100) / 100 : null
}

/** Una diferencia chica entre las retenciones y lo que falta (un redondeo de la compañía) no frena el cobro. */
export const TOLERANCIA_RETENCIONES = 100

export type EstadoIngreso = 'sin_identificar' | 'sin_facturas' | 'esperando' | 'falta_retenciones' | 'para_cobrar' | 'cobrado' | 'diferencia' | 'descartado'

export const NOMBRE_ESTADO_INGRESO: Record<EstadoIngreso, string> = {
  sin_identificar: 'Sin identificar',
  // Sin el detalle del pago (llega con las retenciones) todavía no se pueden elegir las facturas
  sin_facturas: 'Esperando retenciones',
  esperando: 'Esperando el ingreso del pago',
  falta_retenciones: 'Faltan cargar las retenciones',
  para_cobrar: 'Listo para conciliar',
  cobrado: 'Conciliado',
  diferencia: 'No cierra',
  descartado: 'Descartado',
}

/** Lo que falta para que la factura quede cobrada (total menos lo ya acreditado). */
/**
 * Lo que cuenta un comprobante en un pago: su importe original, sin descontar notas de crédito.
 * Si la compañía descontó una NC, se marca la NC en el pago (resta por su cuenta).
 */
export const saldoFactura = (c: Comprobante) => c.total

/** Las cuentas de un ingreso con sus facturas: lo que pagan, lo que entró y la diferencia (retenciones). */
export function cuentaIngreso(i: Ingreso, porId: Map<string, Comprobante>) {
  const facturas = i.facturas.map((id) => porId.get(id)).filter((c): c is Comprobante => !!c)
  const total = facturas.reduce((t, c) => t + saldoFactura(c), 0)
  const diferencia = Math.round((total - i.importe) * 100) / 100
  const falta = Math.round((diferencia - (i.retenciones ?? 0)) * 100) / 100
  const sinRetenciones = i.retenciones === null || i.retenciones === undefined
  // Conciliado = se tocó "Conciliar" en este pago. No alcanza con que las facturas estén cobradas: puede
  // haberse marcado una que ya estaba cobrada a mano. (Los conciliados antes de esto: todas sus facturas
  // cobradas con la fecha del pago.)
  const soloFacturas = facturas.filter((c) => c.tipo !== 'NC')
  const porEstePago = (c: Comprobante) =>
    c.estado === 'cobrada' &&
    c.fechaCobro === i.fecha &&
    c.eventos.some((e) => e.texto.startsWith('Cobro registrado el') && e.texto.includes(i.banco === 'eCheq' ? ': eCheq por' : `pago del ${i.banco} por`))
  const cobradas = !!i.conciliadoEl || (soloFacturas.length > 0 && soloFacturas.every(porEstePago))
  let estado: EstadoIngreso
  if (i.descartado) estado = 'descartado'
  else if (!i.aseguradoraId) estado = 'sin_identificar'
  else if (i.banco === 'Esperado') estado = 'esperando'
  else if (!facturas.length) estado = 'sin_facturas'
  else if (cobradas) estado = 'cobrado'
  else if (Math.abs(falta) <= TOLERANCIA_RETENCIONES) estado = 'para_cobrar'
  else if (sinRetenciones) estado = 'falta_retenciones'
  else estado = 'diferencia'
  // Pago esperado: lo que debería entrar al banco (las facturas menos las retenciones)
  const netoEsperado = Math.round((total - (i.retenciones ?? 0)) * 100) / 100
  return { facturas, total, diferencia, falta, estado, sinRetenciones, netoEsperado }
}

/**
 * El pago esperado que corresponde a un movimiento del banco: de la misma compañía y por lo que se espera
 * (facturas menos retenciones), con el margen de las diferencias chicas.
 */
export function esperadoPara(m: { aseguradoraId: string; importe: number; banco: string }, esperados: { i: Ingreso; netoEsperado: number }[], usados: Set<string>): Ingreso | null {
  if (!m.aseguradoraId || m.banco === 'Esperado') return null
  const x = esperados.find((e) => !usados.has(e.i.id) && e.i.aseguradoraId === m.aseguradoraId && e.netoEsperado > 0 && Math.abs(e.netoEsperado - m.importe) <= TOLERANCIA_RETENCIONES)
  return x?.i ?? null
}

/** Las facturas que puede pagar un ingreso de esa compañía (o de su otra plataforma, como Iutrace). */
export function facturasParaIngreso(i: Ingreso, comprobantes: Comprobante[], cobradasDesde?: string): Comprobante[] {
  const porId = new Map(comprobantes.map((c) => [c.id, c]))
  return comprobantes.filter(
    (c) =>
      // Notas de crédito que la compañía descuenta en el pago (las que no están ya descontadas de una factura sin cobrar)
      (c.tipo === 'NC' &&
        (c.aseguradoraId === i.aseguradoraId || c.presentarEn === i.aseguradoraId) &&
        c.estado !== 'anulada' &&
        (i.facturas.includes(c.id) ||
          (!c.ingresoId && !(c.ncReferencia && porId.get(c.ncReferencia)?.estado === 'anulada')))) ||
      (c.tipo === 'FC' &&
      (c.aseguradoraId === i.aseguradoraId || c.presentarEn === i.aseguradoraId) &&
      (i.facturas.includes(c.id) ||
        (c.estado !== 'cobrada' && c.estado !== 'anulada' && (!c.ingresoId || c.ingresoId === i.id)) ||
        // Las que ya se marcaron cobradas a mano (antes de usar los ingresos) y no tienen pago asociado
        (!!cobradasDesde && c.estado === 'cobrada' && !c.ingresoId && (c.fechaCobro ?? '') >= cobradasDesde))),
  )
}

/** Números de factura pegados de la orden de pago ("21-20893, 0021-00020901 …") → ids. */
export function facturasPorNumero(texto: string, candidatas: Comprobante[]): { ids: string[]; noEncontradas: string[] } {
  const ids: string[] = []
  const noEncontradas: string[] = []
  for (const m of texto.matchAll(/(\d{1,5})\s*[-/ ]\s*(\d{1,8})/g)) {
    const pv = Number(m[1])
    const n = Number(m[2])
    const c = candidatas.find((x) => x.puntoVenta === pv && x.numero === n)
    if (c) ids.push(c.id)
    else noEncontradas.push(`${pv}-${n}`)
  }
  return { ids: [...new Set(ids)], noEncontradas }
}
