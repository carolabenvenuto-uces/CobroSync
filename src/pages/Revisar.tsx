import { otrasPlataformas, seEligeLaVia } from '../domain/canal'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronRight, ExternalLink, FileText, X } from 'lucide-react'
import { PresentarEn } from '../components/PresentarEn'
import { EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { useApp } from '../context/AppContext'
import { atendidaPorOtra } from '../domain/pedidos'
import { aprobar, documentosDe, linkVistaPrevia, nombreDocumento, noSePuedeMover, observar, paraRevisar } from '../domain/revision'
import { calcularSemaforo, NOMBRE_ESTADO_DOCUMENTO } from '../domain/semaforo'
import { ElegirMotivo, motivoListo } from '../components/ElegirMotivo'
import type { Comprobante, ResolucionNc, TipoDocumento } from '../domain/tipos'
import { posiblesNuevas, posiblesOriginales, RESOLUCIONES_NC, resolverCaso } from '../domain/casoNc'
import { formatoComprobante, formatoFecha, formatoPesos } from '../lib/formato'

const COLOR_ESTADO: Record<string, string> = {
  ok: 'text-teal-700',
  en_revision: 'text-sky-700',
  observado: 'text-orange-700',
  faltante: 'text-slate-500',
}

/** Un PDF para mostrar: cada documento (y cada página, si se subió en varias). */
interface Vista {
  clave: string
  tipo: TipoDocumento
  titulo: string
  archivo?: string
  url?: string
}

function vistasDe(c: Comprobante): Vista[] {
  return documentosDe(c)
    .filter((d) => d.estado !== 'faltante')
    .flatMap((d): Vista[] => {
      const nombre = nombreDocumento(c, d.tipo)
      // El mismo archivo subido dos veces (mismo enlace o mismo nombre) se muestra una sola vez
      const vistos = new Set<string>()
      const sinRepetir = (d.adjuntos ?? []).filter((a) => {
        const claves = [a.url, a.archivo?.trim().toLowerCase()].filter(Boolean) as string[]
        if (claves.some((k) => vistos.has(k))) return false
        claves.forEach((k) => vistos.add(k))
        return true
      })
      const partes = sinRepetir.length > 1 ? sinRepetir : [{ archivo: sinRepetir[0]?.archivo ?? d.archivo ?? '', url: sinRepetir[0]?.url ?? d.url }]
      return partes.map((p, i) => ({
        clave: `${d.tipo}-${i}`,
        tipo: d.tipo,
        titulo: partes.length > 1 ? `${nombre} · ${i + 1}` : nombre,
        archivo: p.archivo,
        url: p.url,
      }))
    })
}

/** Cobranzas corrige el siniestro y la patente. */
function EditarDatos({ c, onListo }: { c: Comprobante; onListo: () => void }) {
  const { corregirDatos } = useApp()
  const [siniestro, setSiniestro] = useState(c.siniestro)
  const [patente, setPatente] = useState(c.patente)
  function guardar() {
    // El nombre de los PDF se cambia en el Drive después: se puede seguir revisando
    corregirDatos(c.id, siniestro, patente).catch(() => {})
    onListo()
  }
  return (
    <div className="mt-3 space-y-2">
      {(
        [
          ['Siniestro', siniestro, setSiniestro],
          ['Patente', patente, setPatente],
        ] as const
      ).map(([t, v, set]) => (
        <label key={t} className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {t}
          <input
            value={v}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && guardar()}
            className={`${claseSelect} mt-1 w-full font-normal normal-case tracking-normal text-slate-900`}
          />
        </label>
      ))}
      <div className="flex gap-2">
        <button type="button" onClick={guardar} className="flex-1 rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white hover:bg-marca-oscuro">
          Guardar
        </button>
        <button type="button" onClick={onListo} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Cancelar
        </button>
      </div>
    </div>
  )
}

/** El documento era de otra factura (número mal tipeado): pasa a la que corresponde, también en el Drive. */
function PasarAOtraFactura({ c, tipo, onListo }: { c: Comprobante; tipo: TipoDocumento; onListo: () => void }) {
  const { datos, moverDocumento } = useApp()
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [moviendo, setMoviendo] = useState(false)
  const m = texto.trim().match(/^0*(\d{1,5})\s*[-\s._/]\s*0*(\d{1,8})$/)
  const destino = m ? datos?.comprobantes.find((x) => x.tipo === c.tipo && x.puntoVenta === Number(m[1]) && x.numero === Number(m[2])) : undefined
  const motivo = m ? noSePuedeMover(c, destino, tipo) : null
  const cia = destino ? datos?.aseguradoras.find((a) => a.id === destino.aseguradoraId)?.nombre : ''
  async function pasar() {
    if (!destino || motivo) return
    setMoviendo(true)
    setError('')
    try {
      await moverDocumento(c.id, tipo, destino.id)
      onListo()
    } catch (e) {
      setError((e as Error).message)
      setMoviendo(false)
    }
  }
  return (
    <div className="mt-2 space-y-2 rounded-md bg-slate-50 p-2">
      <input
        autoFocus
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void pasar()
          if (e.key === 'Escape') onListo()
        }}
        placeholder="Número de la factura, por ejemplo 21-20893"
        className={`${claseSelect} w-full`}
        aria-label="Número de la factura que corresponde"
      />
      {m && (motivo ? (
        <p className="text-xs font-semibold text-red-800">{motivo}</p>
      ) : destino && (
        <p className="text-xs text-slate-600">
          <strong>{formatoComprobante(destino)}</strong> · {cia} · {destino.sucursal}
          {destino.siniestro ? ` · Siniestro ${destino.siniestro}` : ''}
        </p>
      ))}
      {error && <p className="text-xs font-semibold text-red-800">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={!destino || !!motivo || moviendo} onClick={() => void pasar()} className="flex-1 rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
          {moviendo ? 'Pasando…' : 'Pasar a esa factura'}
        </button>
        <button type="button" onClick={onListo} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
          Cancelar
        </button>
      </div>
      <p className="text-[11px] text-slate-500">En esta factura queda como faltante.</p>
    </div>
  )
}

/**
 * Cobranzas: revisar la documentación en seguidilla. El PDF a la izquierda, los datos de la factura a la
 * derecha; al aprobar u observar pasa sola a la siguiente (de la más vieja a la más nueva).
 * Teclas: A aprueba, O observa, → saltea.
 */
export default function Revisar() {
  const { datos, hoy, usuario, administradora, actualizarComprobante, registrarEvento, abrirLegajo, tomarParaRevisar } = useApp()
  // Las que al ir a tomarlas ya tenía otra persona de Cobranzas (por unos minutos no se muestran)
  const [deOtra, setDeOtra] = useState<Record<string, number>>({})
  const [tomada, setTomada] = useState<string | null>(null)
  const tomadaRef = useRef<string | null>(null)
  const [compania, setCompania] = useState('')
  const [sucursal, setSucursal] = useState('')
  // Las que ya se revisaron (o saltearon) en esta pasada
  const [hechas, setHechas] = useState<string[]>([])
  const [salteadas, setSalteadas] = useState<string[]>([])
  const [vistaElegida, setVistaElegida] = useState('')
  const [observando, setObservando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [comentario, setComentario] = useState('')
  const [tipoObservado, setTipoObservado] = useState<TipoDocumento>('factura')
  const [editando, setEditando] = useState(false)
  const [pasando, setPasando] = useState<TipoDocumento | null>(null)
  // Compañías con otra plataforma (Allianz y Utrace): hay que elegir a cuál va, según la orden, antes de aprobar
  const [ordenElegida, setOrdenElegida] = useState(false)
  const [viaElegidaAca, setViaElegidaAca] = useState(false)
  // Caso de nota de crédito: a qué factura corresponde, la refacturación y qué se hace (se elige acá)
  const [ncOriginal, setNcOriginal] = useState('')
  const [ncNueva, setNcNueva] = useState('')
  const [ncResolucion, setNcResolucion] = useState<ResolucionNc | ''>('')
  const [ncUsarOrden, setNcUsarOrden] = useState(false)

  const enRevision = useMemo(
    () => (datos?.comprobantes ?? []).filter((c) => !c.pausa && calcularSemaforo(c, hoy).etapa === 'en_revision'),
    [datos, hoy],
  )
  // Las que subió una persona de Cobranzas las aprueba otra; las que está revisando otra, quedan para ella
  const lasSubisteVos = enRevision.filter((c) => paraRevisar(c, usuario, administradora).length === 0).length
  const recien = (id: string) => deOtra[id] !== undefined && Date.now() - deOtra[id] < 5 * 60_000
  const disponibles = enRevision.filter((c) => paraRevisar(c, usuario, administradora).length > 0 && !atendidaPorOtra(c, usuario) && !recien(c.id))
  const lasRevisaOtra = enRevision.filter((c) => atendidaPorOtra(c, usuario) || recien(c.id)).length

  const cola = useMemo(
    () =>
      disponibles
        .filter((c) => !hechas.includes(c.id))
        .filter((c) => !compania || c.aseguradoraId === compania)
        .filter((c) => !sucursal || c.sucursal === sucursal)
        // Las salteadas, al final
        .sort((a, b) => Number(salteadas.includes(a.id)) - Number(salteadas.includes(b.id)) || a.fecha.localeCompare(b.fecha)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enRevision, hechas, salteadas, compania, sucursal, usuario, administradora, deOtra],
  )
  // La que se está mirando queda fija: antes era siempre la primera de la cola, y si entraba una más
  // vieja (la sucursal subía PDF de otra factura), saltaba sola a esa
  const [actual, setActual] = useState<string | null>(null)
  const [seFue, setSeFue] = useState<string | null>(null)
  const c = cola.find((x) => x.id === actual) ?? cola[0]
  const anterior = useRef<{ id: string; nombre: string } | null>(null)
  useEffect(() => {
    // Si la que se estaba mirando dejó de estar para revisar sin que la tocaras acá (la resolvió otra
    // persona, la sucursal cambió algo), se avisa en lugar de cambiar sin explicación
    const a = anterior.current
    if (a && a.id !== c?.id && !hechas.includes(a.id) && !salteadas.includes(a.id) && actual === a.id) setSeFue(a.nombre)
    anterior.current = c ? { id: c.id, nombre: formatoComprobante(c) } : null
    if (c && c.id !== actual) setActual(c.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id])
  const aseguradora = c ? datos?.aseguradoras.find((a) => a.id === c.aseguradoraId) : undefined
  const todas = datos?.comprobantes ?? []
  const esNc = c?.tipo === 'NC'
  const original = esNc ? todas.find((x) => x.id === ncOriginal) : undefined
  const nueva = esNc ? todas.find((x) => x.id === ncNueva) : undefined
  // En una NC se ven también los PDF de la factura que cancela y de la nueva (con sus órdenes)
  const conPrefijo = (f: Comprobante | undefined, prefijo: string, etiqueta: string) =>
    f ? vistasDe(f).map((v) => ({ ...v, clave: `${prefijo}-${v.clave}`, titulo: `${etiqueta}: ${v.titulo}` })) : []
  const vistas = c ? [...vistasDe(c), ...conPrefijo(original, 'orig', 'Cancela'), ...conPrefijo(nueva, 'nueva', 'Nueva')] : []
  const vista = vistas.find((v) => v.clave === vistaElegida) ?? vistas.find((v) => documentosDe(c!).find((d) => d.tipo === v.tipo)?.estado === 'en_revision') ?? vistas[0]
  const revisables = c ? paraRevisar(c, usuario, administradora) : []

  // Que dos personas de Cobranzas no revisen la misma factura: antes de mostrarla se toma en el servidor;
  // si ya la tiene otra, se pasa a la siguiente. Al irse, se libera.
  // Si no se pudo confirmar en el servidor que nadie más la tiene (CobroSync ocupado, sin conexión)
  const [sinConfirmar, setSinConfirmar] = useState(false)
  useEffect(() => {
    if (!c) return
    const id = c.id
    let vigente = true
    let reintento: number | undefined
    setTomada(null)
    setSinConfirmar(false)
    // Se toma (y se renueva cada 5 minutos: si no, a los 15 se vencía y la otra persona caía en la misma).
    // Si el servidor no contesta, se reintenta; antes se dejaba revisar igual y dos personas se pisaban.
    const tomar = (intento: number) =>
      tomarParaRevisar(id)
        .then((r) => {
          if (!vigente) return
          if (r.tomada) {
            tomadaRef.current = id
            setTomada(id)
            setSinConfirmar(false)
            reintento = window.setTimeout(() => tomar(0), 5 * 60_000)
          } else {
            // la tiene otra persona (por ejemplo, se le venció a una y la tomó la otra)
            if (tomadaRef.current === id) tomadaRef.current = null
            setDeOtra((d) => ({ ...d, [id]: Date.now() }))
          }
        })
        .catch(() => {
          if (!vigente) return
          if (intento < 3) {
            reintento = window.setTimeout(() => tomar(intento + 1), 3000 * (intento + 1))
            return
          }
          // después de varios intentos se deja revisar, pero con aviso, y se sigue intentando
          setTomada(id)
          setSinConfirmar(true)
          reintento = window.setTimeout(() => tomar(0), 30_000)
        })
    tomar(0)
    return () => {
      vigente = false
      window.clearTimeout(reintento)
      if (tomadaRef.current === id) {
        tomadaRef.current = null
        actualizarComprobante(id, { atendiendo: null })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id])
  const lista = !!c && tomada === c.id

  // Al pasar a otra factura, se empieza por su primer documento para revisar
  useEffect(() => {
    setVistaElegida('')
    setObservando(false)
    setMotivo('')
    setComentario('')
    setEditando(false)
    setPasando(null)
    setOrdenElegida(false)
    setViaElegidaAca(false)
    setNcOriginal(c?.ncFacturaOriginal ?? c?.ncReferencia ?? '')
    setNcNueva(c?.ncRefactura ?? '')
    setNcResolucion(c?.ncResolucion ?? '')
    setNcUsarOrden(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id])

  function siguiente(id: string) {
    setHechas((h) => [...h, id])
  }
  const companiaDeC = c ? datos?.aseguradoras.find((a) => a.id === c.aseguradoraId) : undefined
  const faltaPlataforma = !!c && c.tipo === 'FC' && !ordenElegida && otrasPlataformas(companiaDeC, datos?.aseguradoras ?? []).length > 0
  // La Caja (mail o CLAIMS según la orden): hay que elegir la vía antes de aprobar
  const eligeVia = !!c && c.tipo === 'FC' && seEligeLaVia(companiaDeC)
  const faltaVia = eligeVia && !viaElegidaAca
  const necesitaNueva = !!RESOLUCIONES_NC.find((r) => r.clave === ncResolucion)?.necesitaNueva
  const faltaCaso = esNc && (!original || !ncResolucion || (necesitaNueva && !nueva))
  function aprobarTodo() {
    if (!c || !lista || !revisables.length || faltaPlataforma || faltaVia || faltaCaso) return
    const r = aprobar(c, revisables, hoy)
    actualizarComprobante(c.id, r.campos)
    registrarEvento(c.id, r.evento.tipo, r.evento.texto)
    // Nota de crédito: se resuelve el caso entero (la NC, la factura que la motivó y la nueva)
    if (esNc && original && ncResolucion) {
      for (const x of resolverCaso({ nc: c, original, nueva: necesitaNueva || ncNueva ? nueva : undefined, resolucion: ncResolucion, usarOrdenDeLaOriginal: ncUsarOrden, hoy, autor: usuario?.nombre ?? '' })) {
        actualizarComprobante(x.id, x.campos)
        if (x.evento) registrarEvento(x.id, 'nota_credito', x.evento)
      }
    }
    siguiente(c.id)
  }
  function empezarObservacion() {
    if (!c || !lista) return
    setTipoObservado(vista && revisables.includes(vista.tipo) ? vista.tipo : revisables[0])
    setObservando(true)
  }
  function confirmarObservacion() {
    if (!c || !motivoListo(motivo, comentario)) return
    const r = observar(c, tipoObservado, motivo, comentario)
    actualizarComprobante(c.id, r.campos)
    registrarEvento(c.id, r.evento.tipo, r.evento.texto)
    siguiente(c.id)
  }
  function saltear() {
    if (!c) return
    setSalteadas((s) => [...s.filter((x) => x !== c.id), c.id])
    // La que se mira queda fija: al saltear hay que pasar a la siguiente a mano (primero las no salteadas)
    const otras = cola.filter((x) => x.id !== c.id)
    const proxima = otras.find((x) => !salteadas.includes(x.id)) ?? otras[0]
    if (proxima) setActual(proxima.id)
  }

  // Teclas (salvo mientras se elige un motivo o se escribe)
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'a' || e.key === 'A') aprobarTodo()
      else if (e.key === 'o' || e.key === 'O') empezarObservacion()
      else if (e.key === 'ArrowRight') saltear()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const companias = [...new Set(disponibles.map((x) => x.aseguradoraId))]
    .map((id) => datos?.aseguradoras.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a)
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
  const sucursales = [...new Set(disponibles.map((x) => x.sucursal))].sort()
  const paraPresentar = (datos?.comprobantes ?? []).filter((x) => x.tipo === 'FC' && calcularSemaforo(x, hoy).etapa === 'pres_pendiente').length
  const aclaraciones = [
    lasSubisteVos > 0 && `${lasSubisteVos} ${lasSubisteVos === 1 ? 'la subió' : 'las subió'} Cobranzas: ${lasSubisteVos === 1 ? 'la aprueba' : 'las aprueba'} otra persona`,
    lasRevisaOtra > 0 && `${lasRevisaOtra} ${lasRevisaOtra === 1 ? 'la está revisando' : 'las está revisando'} otra persona`,
  ].filter(Boolean)

  return (
    <>
      <EncabezadoPagina
        titulo="Revisar documentación"
        subtitulo={c ? `${cola.length === 1 ? 'Queda 1' : `Quedan ${cola.length}`} · A aprueba, O observa, → saltea` : undefined}
        acciones={
          <div className="flex flex-wrap gap-2">
            <select value={compania} onChange={(e) => setCompania(e.target.value)} className={claseSelect} aria-label="Compañía">
              <option value="">Todas las compañías</option>
              {companias.map((a) => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
            <select value={sucursal} onChange={(e) => setSucursal(e.target.value)} className={claseSelect} aria-label="Sucursal">
              <option value="">Todas las sucursales</option>
              {sucursales.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        }
      />
      {aclaraciones.length > 0 && <p className="-mt-2 mb-3 text-xs text-slate-500">{aclaraciones.join(' · ')}</p>}
      {sinConfirmar && (
        <p className="-mt-1 mb-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-950">
          No se pudo confirmar que nadie más de Cobranzas esté revisando esta factura (CobroSync está ocupado). Fijate con tu compañera antes de aprobar; se sigue intentando.
        </p>
      )}
      {seFue && (
        <p className="-mt-1 mb-3 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          La {seFue} que estabas mirando ya no está para revisar: la tomó o la resolvió otra persona de Cobranzas, o cambió (por ejemplo, la sucursal volvió a subir un PDF). Pasaste a la siguiente.
          <button type="button" onClick={() => setSeFue(null)} className="ml-auto rounded p-0.5 text-sky-700 hover:bg-sky-100" aria-label="Cerrar el aviso">
            <X className="h-4 w-4" />
          </button>
        </p>
      )}

      {!c ? (
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-8 text-center text-sm">
          <p className="font-semibold">No queda nada para revisar{compania || sucursal ? ' con este filtro' : ''}.</p>
          {paraPresentar > 0 && (
            <Link to="/app/presentar" className="mt-3 inline-flex items-center gap-1 font-semibold text-marca hover:underline">
              Ir a Presentar ({paraPresentar}) <ChevronRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* El PDF */}
          <div className="flex min-h-[70vh] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-2 py-1.5">
              {vistas.map((v) => (
                <button
                  key={v.clave}
                  type="button"
                  onClick={() => setVistaElegida(v.clave)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${v.clave === vista?.clave ? 'bg-noche text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {v.titulo}
                </button>
              ))}
              {vista?.archivo && <span className="ml-auto truncate px-2 text-xs text-slate-500">{vista.archivo}</span>}
              {vista?.url && (
                <a href={vista.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-marca hover:underline">
                  <ExternalLink className="h-3.5 w-3.5" /> Abrir aparte
                </a>
              )}
            </div>
            {vista?.url ? (
              <iframe key={vista.url} src={linkVistaPrevia(vista.url)} title={vista.titulo} className="w-full flex-1" allow="autoplay" />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-slate-500">
                <FileText className="h-8 w-8" />
                Este documento no tiene un PDF para mostrar.
              </div>
            )}
          </div>

          {/* Los datos y las acciones */}
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-extrabold">{formatoComprobante(c)}</h2>
                <span className="flex gap-3">
                  {!editando && (
                    <button type="button" onClick={() => setEditando(true)} className="text-xs font-semibold text-marca hover:underline">
                      Corregir datos
                    </button>
                  )}
                  <button type="button" onClick={() => abrirLegajo(c.id)} className="text-xs font-semibold text-marca hover:underline">
                    Ver legajo
                  </button>
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
                {[
                  ['Compañía', aseguradora?.nombre ?? '—'],
                  ['Sucursal', c.sucursal],
                  ['Fecha', formatoFecha(c.fecha)],
                  ['Total', formatoPesos(c.total)],
                  ['Siniestro', c.siniestro || 'Sin dato'],
                  ['Patente', c.patente || 'Sin dato'],
                ].map(([t, v]) => (
                  <div key={t}>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
              {editando && <EditarDatos c={c} onListo={() => setEditando(false)} />}
              {esNc && (
                <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Factura que motivó la NC
                    <select value={ncOriginal} onChange={(e) => setNcOriginal(e.target.value)} className={`${claseSelect} mt-1 w-full font-normal normal-case tracking-normal`}>
                      <option value="">Elegí la factura…</option>
                      {posiblesOriginales(c, todas).map((f) => (
                        <option key={f.id} value={f.id}>
                          {formatoComprobante(f)} · {formatoFecha(f.fecha)} · {formatoPesos(f.total)} · {f.estado === 'cobrada' ? 'cobrada' : f.estado === 'anulada' ? 'anulada' : f.fechaPresentacion ? 'presentada' : 'sin presentar'}
                          {f.anulacionInformada ? ' · avisó NC' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Factura nueva (si se refacturó)
                    <select value={ncNueva} onChange={(e) => setNcNueva(e.target.value)} className={`${claseSelect} mt-1 w-full font-normal normal-case tracking-normal`}>
                      <option value="">No se refacturó</option>
                      {posiblesNuevas(c, original, todas).map((f) => (
                        <option key={f.id} value={f.id}>
                          {formatoComprobante(f)} · {formatoFecha(f.fecha)} · {formatoPesos(f.total)}
                          {original?.siniestro && f.siniestro === original.siniestro ? ' · mismo siniestro' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {nueva && original?.documentos.some((d) => d.tipo === 'orden' && d.estado !== 'faltante') && (
                    <label className="flex items-start gap-2 text-xs">
                      <input type="checkbox" checked={ncUsarOrden} onChange={(e) => setNcUsarOrden(e.target.checked)} className="mt-0.5" />
                      La factura nueva usa la orden firmada de la original
                      {nueva.documentos.some((d) => d.tipo === 'orden' && d.estado !== 'faltante') ? ' (reemplaza la que tiene)' : ''}
                    </label>
                  )}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Qué se hace</div>
                    <div className="mt-1 space-y-1.5">
                      {RESOLUCIONES_NC.map((r) => {
                        const deshabilitada = r.necesitaNueva && !nueva
                        return (
                          <label key={r.clave} className={`flex gap-2 rounded-lg border p-2 text-xs ${ncResolucion === r.clave ? 'border-marca bg-marca/5' : 'border-slate-200'} ${deshabilitada ? 'opacity-50' : 'cursor-pointer'}`}>
                            <input type="radio" name="resolucion-nc" disabled={deshabilitada} checked={ncResolucion === r.clave} onChange={() => setNcResolucion(r.clave)} className="mt-0.5" />
                            <span>
                              <span className="font-semibold text-noche">{r.titulo}</span>
                              <span className="block text-slate-500">{r.detalle}</span>
                            </span>
                          </label>
                        )
                      })}
                    </div>
                    {ncResolucion === 'cruzar' && nueva && (
                      <p className="mt-1.5 text-xs text-slate-600">
                        Diferencia por anulación / refacturación: <strong>{formatoPesos(Math.round((nueva.total - (nueva.acreditado ?? 0) - Math.abs(c.total)) * 100) / 100)}</strong>
                      </p>
                    )}
                  </div>
                </div>
              )}
              <div className="mt-3">
                <PresentarEn c={c} alRevisar elegido={ordenElegida} onElegir={() => setOrdenElegida(true)} />
                {eligeVia && (
                  <div>
                    <div className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${viaElegidaAca ? 'text-slate-500' : 'text-orange-700'}`}>Según la orden, se presenta</div>
                    <div className="inline-flex gap-0.5 rounded-lg bg-slate-200/70 p-0.5 text-xs font-semibold" role="group" aria-label="Por dónde se presenta">
                      {(
                        [
                          ['mail', 'Por mail'],
                          ['portal', 'Por plataforma'],
                        ] as const
                      ).map(([v, t]) => {
                        const marcado = viaElegidaAca && c.viaElegida === v
                        return (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={marcado}
                            onClick={() => {
                              setViaElegidaAca(true)
                              if (c.viaElegida !== v) actualizarComprobante(c.id, { viaElegida: v })
                            }}
                            className={`rounded-md px-3 py-1 ${marcado ? 'bg-white text-noche shadow-sm' : 'text-slate-500 hover:text-noche'}`}
                          >
                            {t}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
              <ul className="space-y-2">
                {documentosDe(c).map((d) => (
                  <li key={d.tipo}>
                    <div className="flex justify-between gap-2">
                      <span className="font-medium">{nombreDocumento(c, d.tipo)}</span>
                      <span className={`text-xs font-semibold ${COLOR_ESTADO[d.estado] ?? ''}`}>{NOMBRE_ESTADO_DOCUMENTO[d.estado]}</span>
                    </div>
                    {d.subidoPor && d.estado !== 'faltante' && (
                      <div className="text-[11px] text-slate-500">
                        {d.subidoPor}
                        {d.fecha ? ` · ${formatoFecha(d.fecha)}` : ''}
                      </div>
                    )}
                    {d.origen === 'varios-automatico' && d.estado === 'en_revision' && (
                      <div className="text-[11px] font-semibold text-amber-800">Asignado por el número del nombre: revisá que corresponda</div>
                    )}
                    {d.estado === 'en_revision' &&
                      (pasando === d.tipo ? (
                        <PasarAOtraFactura c={c} tipo={d.tipo} onListo={() => {
                          setPasando(null)
                          setVistaElegida('')
                        }} />
                      ) : (
                        <button type="button" onClick={() => setPasando(d.tipo)} className="text-[11px] font-semibold text-marca hover:underline">
                          Es de otra factura
                        </button>
                      ))}
                  </li>
                ))}
              </ul>
            </div>

            {observando ? (
              <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm">
                {revisables.length > 1 && (
                  <select value={tipoObservado} onChange={(e) => setTipoObservado(e.target.value as TipoDocumento)} className={`${claseSelect} w-full`} aria-label="Documento">
                    {revisables.map((t) => (
                      <option key={t} value={t}>{nombreDocumento(c, t)}</option>
                    ))}
                  </select>
                )}
                <ElegirMotivo autoFocus motivo={motivo} comentario={comentario} onMotivo={setMotivo} onComentario={setComentario} />
                <div className="flex gap-2">
                  <button type="button" disabled={!motivoListo(motivo, comentario)} onClick={confirmarObservacion} className="flex-1 rounded-lg bg-orange-600 px-3 py-2 font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                    Observar {nombreDocumento(c, tipoObservado).toLowerCase()}
                  </button>
                  <button type="button" onClick={() => setObservando(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {faltaCaso && <p className="text-center text-xs font-semibold text-orange-700">Antes de aprobar, elegí la factura que motivó la NC y qué se hace{necesitaNueva && !nueva ? ' (y la factura nueva)' : ''}.</p>}
                {(faltaPlataforma || faltaVia) && <p className="text-center text-xs font-semibold text-orange-700">Antes de aprobar, elegí {faltaVia && !faltaPlataforma ? 'por dónde' : 'a quién'} se presenta según la orden.</p>}
                <button type="button" disabled={!lista || faltaPlataforma || faltaVia || faltaCaso} onClick={aprobarTodo} className="flex w-full items-center justify-center gap-2 rounded-lg bg-esmeralda px-4 py-2.5 font-semibold text-white hover:bg-teal-600 disabled:opacity-50">
                  <Check className="h-4 w-4" /> {!lista ? 'Verificando…' : esNc ? 'Aprobar el caso' : revisables.length > 1 ? 'Aprobar todo' : 'Aprobar'}
                </button>
                <div className="flex gap-2">
                  <button type="button" disabled={!lista} onClick={empezarObservacion} className="flex-1 rounded-lg border border-orange-300 bg-white px-3 py-2 font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50">
                    Observar
                  </button>
                  <button type="button" onClick={saltear} disabled={cola.length < 2} className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    Saltear →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
