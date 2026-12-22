import type { Comprobante, Documento, ResolucionNc } from './tipos'
import { esNotaTotal } from '../services/erp'

/**
 * El caso de una nota de crédito: a qué factura corresponde, si se refacturó y qué se hace con ella.
 * Se revisa entero (no la NC sola) y se resuelve de una de estas formas.
 */
export const RESOLUCIONES_NC: { clave: ResolucionNc; titulo: string; detalle: string; necesitaNueva: boolean }[] = [
  {
    clave: 'cruzar',
    titulo: 'Cruzar con la factura nueva',
    detalle: 'La NC anula la factura nueva (valores parecidos). Ninguna se presenta; lo que no coincide queda como diferencia por anulación / refacturación.',
    necesitaNueva: true,
  },
  {
    clave: 'presentar_ambas',
    titulo: 'Presentar la NC y la factura nueva',
    detalle: 'Hay mucha diferencia: van juntas a la compañía para que aplique las dos. La NC descuenta de la factura nueva.',
    necesitaNueva: true,
  },
  {
    clave: 'presentar_nc',
    titulo: 'Presentar la NC',
    detalle: 'La NC anula algo de la factura que la motivó y se le presenta a la compañía.',
    necesitaNueva: false,
  },
  {
    clave: 'interna',
    titulo: 'No se presenta',
    detalle: 'La factura que la motivó nunca se presentó: se anula (o se descuenta) y la NC queda interna.',
    necesitaNueva: false,
  },
]

const misma = (nc: Comprobante) => (f: Comprobante) => f.tipo === 'FC' && f.sucursal === nc.sucursal && f.aseguradoraId === nc.aseguradoraId

/** Las facturas que pueden ser la que motivó la NC: primero la ya vinculada, después por importe. */
export function posiblesOriginales(nc: Comprobante, comprobantes: Comprobante[]): Comprobante[] {
  const importe = Math.abs(nc.total)
  return comprobantes
    .filter(misma(nc))
    .filter((f) => f.fecha <= nc.fecha)
    .map((f) => ({ f, d: f.id === (nc.ncFacturaOriginal ?? nc.ncReferencia) ? -1 : f.anulacionInformada ? 0 : Math.abs(f.total - importe) / Math.max(1, importe) }))
    .sort((a, b) => a.d - b.d || b.f.fecha.localeCompare(a.f.fecha))
    .slice(0, 40)
    .map((x) => x.f)
}

/** Las facturas que pueden ser la refacturación: posteriores a la original, mismo siniestro primero. */
export function posiblesNuevas(nc: Comprobante, original: Comprobante | undefined, comprobantes: Comprobante[]): Comprobante[] {
  const ref = original?.total ?? Math.abs(nc.total)
  return comprobantes
    .filter(misma(nc))
    .filter((f) => f.id !== original?.id && f.estado !== 'anulada' && (!original || f.fecha >= original.fecha))
    .map((f) => ({
      f,
      d: f.id === nc.ncRefactura ? -2 : original?.siniestro && f.siniestro === original.siniestro ? -1 : Math.abs(f.total - ref) / Math.max(1, ref),
    }))
    .sort((a, b) => a.d - b.d || b.f.fecha.localeCompare(a.f.fecha))
    .slice(0, 40)
    .map((x) => x.f)
}

export interface CambioCaso {
  id: string
  campos: Partial<Comprobante>
  evento?: string
}

const num = (c: Comprobante) => `${c.tipo} ${c.puntoVenta}-${c.numero}`
const pesos = (n: number) => `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Lo que cambia al resolver el caso (en la NC, la factura que la motivó y la nueva).
 * - Cruzar: la nueva queda anulada con la NC (y la diferencia, anotada).
 * - Presentar las dos: la NC descuenta de la nueva.
 * - Presentar la NC / interna: la NC anula (o descuenta de) la factura que la motivó.
 * Si se pide, la factura nueva toma la orden firmada de la original.
 */
export function resolverCaso(p: {
  nc: Comprobante
  original: Comprobante
  nueva?: Comprobante
  resolucion: ResolucionNc
  usarOrdenDeLaOriginal?: boolean
  hoy: string
  autor: string
}): CambioCaso[] {
  const { nc, original, nueva, resolucion, hoy, autor } = p
  const importe = Math.abs(nc.total)
  const cambios: CambioCaso[] = []
  const contraNueva = (resolucion === 'cruzar' || resolucion === 'presentar_ambas') && !!nueva
  const aplicada = contraNueva && nueva ? nueva : original
  const diferencia = resolucion === 'cruzar' && nueva ? Math.round((nueva.total - (nueva.acreditado ?? 0) - importe) * 100) / 100 : null
  const titulo = RESOLUCIONES_NC.find((r) => r.clave === resolucion)?.titulo ?? resolucion

  cambios.push({
    id: nc.id,
    campos: { ncReferencia: aplicada.id, ncInformada: true, ncFacturaOriginal: original.id, ncRefactura: nueva?.id ?? null, ncResolucion: resolucion, ncDiferencia: diferencia },
    evento: `Caso revisado: corresponde a ${num(original)}${nueva ? `, refacturada en ${num(nueva)}` : ''}. ${titulo}${diferencia ? ` (diferencia por anulación / refacturación: ${pesos(diferencia)})` : ''}`,
  })

  // La factura que motivó la NC
  const refacturacion = { decision: nueva ? ('si' as const) : ('no' as const), importe: nueva?.total ?? null, fecha: hoy, autor }
  if (aplicada.id === original.id) {
    const total = esNotaTotal(importe, original)
    cambios.push({
      id: original.id,
      campos:
        original.estado === 'cobrada'
          ? { anulacionInformada: null, refacturacion }
          : total
            ? { estado: 'anulada', anulacionInformada: null, refacturacion }
            : { acreditado: (original.acreditado ?? 0) + importe, anulacionInformada: null, refacturacion },
      evento:
        original.estado === 'cobrada'
          ? `Nota de crédito ${num(nc)} (la factura ya estaba cobrada)`
          : total
            ? `Anulada con la nota de crédito ${num(nc)}`
            : `Nota de crédito parcial ${num(nc)} por ${pesos(importe)}`,
    })
  } else {
    cambios.push({ id: original.id, campos: { anulacionInformada: null, refacturacion }, evento: `Nota de crédito ${num(nc)}: se refacturó en ${nueva ? num(nueva) : '—'}` })
  }

  // La factura nueva
  if (nueva) {
    const campos: Partial<Comprobante> = {}
    let evento = `Refacturación de ${num(original)} (nota de crédito ${num(nc)})`
    if (resolucion === 'cruzar') {
      campos.estado = 'anulada'
      evento = `Anulada con la nota de crédito ${num(nc)} (cruce de la refacturación de ${num(original)})${diferencia ? `. Diferencia por anulación / refacturación: ${pesos(diferencia)}` : ''}`
    } else if (resolucion === 'presentar_ambas') {
      campos.acreditado = (nueva.acreditado ?? 0) + importe
      evento = `Se presenta junto con la nota de crédito ${num(nc)}, que descuenta ${pesos(importe)} (refacturación de ${num(original)})`
    }
    if (p.usarOrdenDeLaOriginal) {
      const orden = original.documentos.find((d) => d.tipo === 'orden' && d.estado !== 'faltante')
      if (orden) {
        const copia: Documento = { ...orden, estado: 'aprobado' }
        campos.documentos = [...nueva.documentos.filter((d) => d.tipo !== 'orden'), copia]
        evento += '. Usa la orden firmada de la factura original'
      }
    }
    cambios.push({ id: nueva.id, campos, evento })
  }
  return cambios
}
