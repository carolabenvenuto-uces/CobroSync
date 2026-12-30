import { useConMargen } from '../lib/useConMargen'
import { copiarTexto } from '../lib/copiar'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMensajeTemporal } from '../lib/useMensajeTemporal'
import { DeshacerPresentacion } from '../components/DeshacerPresentacion'
import { paraPresentar } from '../domain/presentar'
import { ArrowLeft, CalendarCheck, Check, ChevronDown, ChevronRight, Copy, Download, ExternalLink, Mail, MonitorUp, Receipt, Search, X } from 'lucide-react'
import { EtiquetaMipyme } from '../components/ui/Badges'
import { EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { useApp, useComprobantes } from '../context/AppContext'
import { atendidaPorOtra } from '../domain/pedidos'
import { esMipyme } from '../domain/plazos'
import type { Aseguradora, Comprobante } from '../domain/tipos'
import { comprimirPdf } from '../lib/comprimirPdf'
import { unirPdf } from '../lib/unirPdf'
import { avisarSiniestroEnGoogle, bajarDocumentoDeGoogle, listarDocumentosDeGoogle, presentarPorMailEnGoogle } from '../services/google'
import { armarMailPresentacion, armarMailSiniestro } from '../domain/mailPresentacion'
import { NOMBRE_VIA, otrasPlataformas, plataformaDe, seEligeLaVia, viaDe, type Via } from '../domain/canal'
import { diasHabiles, sumarDias } from '../lib/fechas'
import { enlacesDe, separarLista } from '../lib/listas'
import { descargarExcel, fechaExcel } from '../lib/exportar'
import { formatoComprobante, formatoFecha, formatoPesos } from '../lib/formato'

/** Minutos que una factura queda "tomada" por quien está presentando, para que la otra persona no la presente también. */

/**
 * Presentar a las compañías: lo de cada día, agrupado por compañía y por cómo recibe las facturas
 * (mail, plataforma o las dos, según Ajustes → Compañías; acá no se cambia). Por compañía: descargar todos los documentos juntos, armar el mail (o abrir
 * la plataforma) y marcar como presentadas de una vez. También vuelven acá las facturas cuya
 * documentación la compañía pidió reenviar.
 */
export default function Presentar() {
  const { datos, hoy, usuario, fuente, abrirLegajo, actualizarComprobante, registrarEvento, reservarFacturas, consultaRapida, reservas } = useApp()
  const comprobantes = useComprobantes()
  const { aseguradoras } = datos!
  const compania = (id: string) => aseguradoras.find((a) => a.id === id)
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const [fecha, setFecha] = useState(hoy)
  const [buscar, setBuscar] = useState('')
  // modo: presentar (con los PDF) o avisar que el siniestro no está habilitado en la plataforma
  const [mails, setMails] = useState<{ a: Aseguradora | undefined; via: Via; lista: Comprobante[]; plataforma?: Aseguradora; modo?: 'presentar' | 'siniestro' } | null>(null)
  const [mensaje, setMensaje] = useMensajeTemporal<{ texto: string; error?: boolean }>()
  const [descargando, setDescargando] = useState<string | null>(null)

  const filas = useMemo(() => comprobantes.filter((c) => paraPresentar(c, hoy)), [comprobantes, hoy])
  // Avisos de NC de la sucursal que Cobranzas todavía no revisó: arriba de todo, para que no se pasen
  const ncPorRevisar = useMemo(
    () => comprobantes.filter((c) => c.tipo === 'FC' && c.anulacionInformada && !c.anulacionInformada.parcial && c.estado !== 'anulada' && c.estado !== 'cobrada'),
    [comprobantes],
  )
  const [verNc, setVerNc] = useState(false)
  // Las que se marcaron presentadas hoy (por cualquiera de Cobranzas): para deshacer la que se marcó por error
  const [verHoy, setVerHoy] = useState(false)
  const presentadasHoy = useMemo(
    () =>
      comprobantes
        .filter((c) => c.tipo === 'FC' && c.fechaPresentacion && c.estado === 'presentada')
        .map((c) => ({ c, e: [...c.eventos].reverse().find((e) => e.tipo === 'presentacion' && e.fecha === hoy) }))
        .filter((x): x is { c: Comprobante; e: NonNullable<typeof x.e> } => !!x.e),
    [comprobantes, hoy],
  )
  const texto = buscar.trim().toLowerCase()
  const visibles = texto ? filas.filter((c) => [formatoComprobante(c), c.siniestro, c.patente, c.ref, c.sucursal].join(' ').toLowerCase().includes(texto)) : filas

  // Agrupadas por compañía y por vía (cómo está definida en Ajustes → Compañías), de la que tiene más facturas a la que menos.
  // Una compañía que recibe por las dos queda dividida según cómo empieza el siniestro.
  const grupos = useMemo(() => {
    const m = new Map<string, { a: Aseguradora | undefined; via: Via; lista: Comprobante[]; plataforma?: Aseguradora }>()
    for (const c of visibles) {
      const a = compania(c.aseguradoraId)
      // Marcada en Revisar para otra plataforma de la compañía (por ejemplo, Allianz por Iutrace): fila aparte,
      // con la vía y los contactos de la ficha de esa plataforma
      const plataforma = plataformaDe(a, c, aseguradoras)
      const via = viaDe(plataforma ?? a, c)
      const clave = plataforma ? `${c.aseguradoraId}|en:${plataforma.id}|${via}` : `${c.aseguradoraId}|${via}`
      const g = m.get(clave) ?? { a, via, lista: [], plataforma }
      g.lista.push(c)
      m.set(clave, g)
    }
    return [...m.entries()]
      .map(([id, g]) => ({ ...g, id, dividida: (g.plataforma ?? g.a)?.canal === 'ambas', lista: g.lista.sort((x, y) => x.fecha.localeCompare(y.fecha)) }))
      // De la A a la Z (las de otra plataforma, por el nombre de esa plataforma); la misma compañía dividida, mail antes que plataforma
      .sort((x, y) => ((x.plataforma ?? x.a)?.nombre ?? '').localeCompare((y.plataforma ?? y.a)?.nombre ?? '', 'es', { sensitivity: 'base' }) || x.via.localeCompare(y.via))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibles, aseguradoras])

  // Quién tiene la factura: una reserva de Presentar de otra persona, o tomada en Revisar
  const ocupadaPor = (c: Comprobante): string | null => {
    const r = reservas[c.id]
    if (r && r.por !== usuario && Date.parse(r.hasta) > Date.now()) return r.por
    return atendidaPorOtra(c, usuario)
  }
  // La reserva se hace en el servidor en el momento: si otra persona tildó la misma un instante antes,
  // a esta no se le da y se destilda sola (antes se enteraba recién en la consulta del minuto)
  // Las que se están reservando (hasta que el servidor contesta no se puede descargar, mandar ni marcar)
  const [reservando, setReservando] = useState<Set<string>>(new Set())
  const tomarlas = (lista: Comprobante[]) => {
    const ids = lista.filter((c) => !ocupadaPor(c)).map((c) => c.id)
    if (!ids.length) return
    setReservando((r) => new Set([...r, ...ids]))
    reservarFacturas(ids)
      .finally(() => setReservando((r) => new Set([...r].filter((x) => !ids.includes(x)))))
      .then((deOtra) => {
        const quitar = Object.keys(deOtra)
        if (!quitar.length) return
        setElegidas((e) => new Set([...e].filter((id) => !quitar.includes(id))))
        const nombres = quitar.map((id) => {
          const c = comprobantes.find((x) => x.id === id)
          return c ? formatoComprobante(c) : id
        })
        setMensaje({ texto: `${nombres.join(', ')} ya ${quitar.length === 1 ? 'la está' : 'las está'} presentando ${[...new Set(Object.values(deOtra))].join(', ')}: se ${quitar.length === 1 ? 'destildó' : 'destildaron'}.`, error: true })
      })
      .catch(() => {
        // No se pudo confirmar: se destildan, para no presentar algo que puede tener la otra persona
        setElegidas((e) => new Set([...e].filter((id) => !ids.includes(id))))
        setMensaje({ texto: 'No se pudo confirmar que estén libres (CobroSync ocupado): se destildaron. Probá de nuevo en unos segundos.', error: true })
      })
  }

  const elegidasDe = (lista: Comprobante[]) => lista.filter((c) => elegidas.has(c.id))
  // Al tildar una factura queda a tu nombre (la otra persona la ve en gris, "la tiene …"); al destildarla
  // se libera. Antes se reservaba recién al descargar o mandar el mail, y dos personas podían elegir la misma.
  const soltarlas = (lista: Comprobante[]) => {
    const ids = lista.filter((c) => reservas[c.id]?.por === usuario || c.atendiendo?.por === usuario).map((c) => c.id)
    if (ids.length) reservarFacturas([], ids).catch(() => {})
  }
  const alternar = (id: string) => {
    const n = new Set(elegidas)
    const c = comprobantes.find((x) => x.id === id)
    if (n.has(id)) {
      n.delete(id)
      if (c) soltarlas([c])
    } else {
      n.add(id)
      if (c) tomarlas([c])
    }
    setElegidas(n)
  }
  const elegirTodas = (lista: Comprobante[], si: boolean) => {
    const n = new Set(elegidas)
    const tomar: Comprobante[] = []
    for (const c of lista) {
      if (si && !ocupadaPor(c)) {
        if (!n.has(c.id)) tomar.push(c)
        n.add(c.id)
      } else n.delete(c.id)
    }
    if (si) tomarlas(tomar)
    else soltarlas(lista)
    setElegidas(n)
  }
  // Mientras sigan tildadas, la reserva se renueva (vence a los 20 minutos)
  const elegidasRef = useRef(elegidas)
  elegidasRef.current = elegidas
  useEffect(() => {
    const t = window.setInterval(() => {
      const ids = elegidasRef.current
      if (ids.size) tomarlas(comprobantes.filter((c) => ids.has(c.id)))
    }, 8 * 60_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comprobantes])

  const porDonde: Record<Via, string> = { mail: 'por mail', portal: 'por su plataforma', ambas: 'por mail y su plataforma' }
  function marcarPresentadas(a: Aseguradora | undefined, via: Via, lista: Comprobante[], plataforma?: Aseguradora) {
    for (const c of lista) {
      actualizarComprobante(c.id, {
        fechaPresentacion: fecha,
        vencimiento: sumarDias(fecha, a?.plazoPagoDias ?? 30),
        estado: 'presentada',
        reenviar: null,
        atendiendo: null,
        pasos: null,
      })
      registrarEvento(c.id, 'presentacion', `${c.reenviar ? 'Documentación reenviada' : 'Presentado'} a ${a?.nombre ?? 'la compañía'} ${plataforma ? `por ${plataforma.nombre}` : porDonde[via]} (con ${lista.length} facturas)`)
    }
    elegirTodas(lista, false)
    setMensaje({ texto: `Listo: ${lista.length} ${lista.length === 1 ? 'factura quedó presentada' : 'facturas quedaron presentadas'} a ${a?.nombre ?? 'la compañía'} el ${formatoFecha(fecha)}.` })
  }

  // Compañías con otra plataforma (Allianz y Utrace): a cuál se presenta y se reclama; cambia de fila acá
  function pasarA(a: Aseguradora | undefined, lista: Comprobante[], destino: Aseguradora | null) {
    for (const c of lista) {
      actualizarComprobante(c.id, { presentarEn: destino?.id ?? null })
      registrarEvento(c.id, 'mensaje', `Se presenta y se reclama a ${destino?.nombre ?? a?.nombre ?? 'la compañía'}`)
    }
    elegirTodas(lista, false)
    setMensaje({ texto: `${lista.length} ${lista.length === 1 ? 'pasó' : 'pasaron'} a ${destino?.nombre ?? a?.nombre ?? 'la compañía'}: se presentan y se reclaman ahí.` })
  }

  function cambiarVia(lista: Comprobante[], v: 'mail' | 'portal') {
    for (const c of lista) {
      actualizarComprobante(c.id, { viaElegida: v })
      registrarEvento(c.id, 'mensaje', `Según la orden, se presenta ${v === 'mail' ? 'por mail' : 'por la plataforma'}`, false, true)
    }
    elegirTodas(lista, false)
    setMensaje({ texto: `${lista.length} ${lista.length === 1 ? 'pasó' : 'pasaron'} a "${v === 'mail' ? 'por mail' : 'por plataforma'}".` })
  }

  // Mail y plataforma: cada paso por separado; con los dos hechos, queda presentada (y se va de la lista)
  function marcarPaso(a: Aseguradora | undefined, lista: Comprobante[], paso: 'mail' | 'plataforma', plataforma?: Aseguradora) {
    const completas: Comprobante[] = []
    for (const c of lista) {
      const pasos = { ...(c.pasos ?? {}), [paso]: fecha }
      if (pasos.mail && pasos.plataforma) {
        completas.push(c)
        continue
      }
      // todavía falta el otro paso: sigue a nombre de quien la está presentando
      actualizarComprobante(c.id, { pasos })
      registrarEvento(c.id, 'aviso', paso === 'mail' ? 'Mail enviado. Falta subirla a la plataforma.' : 'Subida a la plataforma. Falta mandar el mail.', false, true)
    }
    if (completas.length) marcarPresentadas(a, 'ambas', completas, plataforma)
    const faltan = lista.length - completas.length
    elegirTodas(lista, false)
    setMensaje({
      texto: [
        completas.length ? `${completas.length} ${completas.length === 1 ? 'quedó presentada' : 'quedaron presentadas'} el ${formatoFecha(fecha)}` : '',
        faltan ? `${faltan} con el ${paso === 'mail' ? 'mail' : 'paso de la plataforma'} marcado: ${faltan === 1 ? 'falta' : 'les falta'} ${paso === 'mail' ? 'subirlas a la plataforma' : 'el mail'}` : '',
      ]
        .filter(Boolean)
        .join(' · ') + '.',
    })
  }

  // Un mail por factura, cada uno con el detalle de su factura y siniestro
  function armarMails(a: Aseguradora | undefined, via: Via, lista: Comprobante[], plataforma?: Aseguradora, modo: 'presentar' | 'siniestro' = 'presentar') {
    tomarlas(lista)
    setMails({ a, via, lista, plataforma, modo })
  }

  // Todos los PDF de las facturas elegidas, cada uno por separado, con el número de factura en cada nombre
  // juntos: la factura y la orden de cada factura en un solo PDF (opcional)
  async function descargar(id: string, lista: Comprobante[], juntos = false, pesoMaximoMb = 10) {
    tomarlas(lista)
    if (fuente.tipo !== 'google') {
      setMensaje({ texto: 'La descarga de los documentos funciona en la versión conectada a la cuenta de la empresa.', error: true })
      return
    }
    setDescargando(id)
    try {
      // Primero la lista (rápido) y después cada PDF por separado, a medida que llega: así la pantalla no se traba
      const r = await listarDocumentosDeGoogle(lista.map((c) => c.id))
      const bajar = (nombre: string, bytes: Uint8Array) => {
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
        const enlace = document.createElement('a')
        enlace.href = url
        enlace.download = nombre
        document.body.appendChild(enlace)
        enlace.click()
        enlace.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
      // De a una factura (juntos) o de a un archivo
      const tandas = juntos
        ? [...r.archivos.reduce((m, x) => m.set(x.comprobante, [...(m.get(x.comprobante) ?? []), x]), new Map<string, typeof r.archivos>()).values()]
        : r.archivos.map((x) => [x])
      let bajados = 0
      let noSeUnieron = 0
      // Cada plataforma acepta hasta cierto peso por PDF (10 MB, o lo que diga la compañía: San Cristóbal 5):
      // si pasa, se achica (las imágenes de los escaneos con menos resolución); si aun así pasa, se avisa
      const MB = pesoMaximoMb > 0 ? pesoMaximoMb : 10
      const MAXIMO = MB * 1024 * 1024
      const muyGrandes: string[] = []
      let achicados = 0
      const aMedida = async (bytes: Uint8Array) => {
        if (bytes.length <= MAXIMO) return bytes
        const chico = await comprimirPdf(bytes, MAXIMO).catch(() => bytes)
        if (chico.length < bytes.length) achicados++
        return chico
      }
      const numero = (t: (typeof r.archivos)[number]) => t.juntos.replace(/ FC OR\.pdf$/, '')
      // Varias a la vez (de a una tardaba mucho): se piden 4 juntas y se guardan en orden a medida que llegan
      const usados = new Set<string>()
      const sinRepetir = (nombre: string) => {
        const base = /\.pdf$/i.test(nombre) ? nombre : `${nombre}.pdf`
        let n = base
        for (let k = 2; usados.has(n.toLowerCase()); k++) n = base.replace(/\.pdf$/i, ` (${k}).pdf`)
        usados.add(n.toLowerCase())
        return n
      }
      let noBajaron = 0
      const pedir = (tanda: typeof r.archivos) =>
        Promise.all(
          tanda.map(async (x) => {
            try {
              const d = await bajarDocumentoDeGoogle(x.id)
              return { x: { ...x, nombre: d.nombre || x.nombre }, bytes: aBytes(d.base64) }
            } catch {
              noBajaron++
              return null
            }
          }),
        ).then((l) => l.filter((p): p is { x: (typeof r.archivos)[number]; bytes: Uint8Array } => p !== null))
      const A_LA_VEZ = 4
      const pedidos = tandas.slice(0, A_LA_VEZ).map(pedir)
      for (const [n, tanda] of tandas.entries()) {
        setMensaje({ texto: `Bajando ${n + 1} de ${tandas.length}…` })
        const partes = (await pedidos[n]).map((p) => ({ ...p, x: { ...p.x, nombre: sinRepetir(p.x.nombre) } }))
        if (tandas[n + A_LA_VEZ]) pedidos.push(pedir(tandas[n + A_LA_VEZ]))
        if (!partes.length) continue
        let unido: Uint8Array | null = null
        if (partes.length > 1) {
          try {
            unido = await unirPdf(partes.map((p) => p.bytes))
          } catch {
            // un PDF que no se puede abrir (por ejemplo, protegido): se bajan por separado
            noSeUnieron++
          }
        }
        if (unido) {
          if (unido.length > MAXIMO) setMensaje({ texto: `Bajando ${n + 1} de ${tandas.length}… (achicando ${numero(tanda[0])}, pesa más de ${MB} MB)` })
          const listo = await aMedida(unido)
          if (listo.length <= MAXIMO) {
            bajar(tanda[0].juntos, listo)
            bajados++
          } else {
            muyGrandes.push(numero(tanda[0]))
            for (const p of partes) {
              bajar(p.x.nombre, await aMedida(p.bytes))
              bajados++
            }
          }
        } else {
          for (const p of partes) {
            const listo = await aMedida(p.bytes)
            if (listo.length > MAXIMO) muyGrandes.push(p.x.nombre)
            bajar(p.x.nombre, listo)
            bajados++
          }
        }
        // una pausa corta: el navegador no corta las descargas seguidas
        await new Promise((listo) => setTimeout(listo, 150))
      }
      setMensaje({
        texto: `Descargado: ${bajados} PDF${juntos ? ' (factura y orden juntas)' : ''}${r.faltan ? ` · ${r.faltan} sin archivo` : ''}${noBajaron ? ` · ${noBajaron} no se encontraron en Drive` : ''}${noSeUnieron ? ` · ${noSeUnieron} no se pudieron unir y bajaron por separado` : ''}${achicados ? ` · ${achicados} ${achicados === 1 ? 'se achicó' : 'se achicaron'} para que pesen menos de ${MB} MB` : ''}${muyGrandes.length ? ` · ${muyGrandes.join(', ')}: aun achicado pasa los ${MB} MB que acepta la plataforma` : ''}.`,
        error: r.faltan > 0 || noBajaron > 0 || noSeUnieron > 0 || muyGrandes.length > 0,
      })
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : 'No se pudieron descargar los documentos.', error: true })
    } finally {
      setDescargando(null)
    }
  }

  function exportar() {
    descargarExcel(
      `para-presentar-${hoy}`,
      ['Compañía', 'Canal', 'Comprobante', 'Sucursal', 'Siniestro', 'Patente', 'Total', 'Doc. aprobada', 'Reenvío'],
      filas.map((c) => {
        const a = compania(c.aseguradoraId)
        return [a?.nombre ?? '', plataformaDe(a, c, aseguradoras)?.nombre ?? { mail: 'Mail', portal: 'Plataforma', ambas: 'Mail y plataforma' }[viaDe(a, c)], formatoComprobante(c), c.sucursal, c.siniestro, c.patente, c.total, fechaExcel(c.fechaAprobacion ?? null), c.reenviar ? 'Sí' : '']
      }),
    )
  }

  const boton = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold hover:bg-fondo disabled:opacity-50'
  const [abierta, setAbiertaSola] = useState<string | null>(null)
  // Dentro de una compañía: buscar por siniestro (en Utrace las de un mismo siniestro se cargan juntas)
  const [busquedaAca, setBusquedaAca] = useState<{ en: string | null; texto: string }>({ en: null, texto: '' })
  const buscarAca = busquedaAca.en === abierta ? busquedaAca.texto : ''
  const setBuscarAca = (texto: string) => setBusquedaAca({ en: abierta, texto })
  // Al abrir o cerrar una compañía, el aviso de lo último que se hizo (de otra compañía) se va
  const setAbierta = (id: string | null) => {
    setAbiertaSola(id)
    setMensaje(null)
  }
  const grupo = grupos.find((g) => g.id === abierta) ?? null
  useEffect(() => {
    if (!abierta) return
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && !mails && setAbierta(null)
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [abierta, mails])
  // Con una compañía abierta, los cambios de la otra persona se consultan cada 10 segundos
  useEffect(() => {
    if (!abierta) return
    consultaRapida(true)
    return () => consultaRapida(false)
  }, [abierta, consultaRapida])

  return (
    <>
      <EncabezadoPagina titulo="Presentar a las compañías" sucursal />

      {ncPorRevisar.length > 0 && (
        <div className="mb-4 rounded-xl border-2 border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-950">
          <button type="button" onClick={() => setVerNc(!verNc)} className="flex w-full items-center gap-2 text-left font-bold">
            <Receipt className="h-4 w-4 shrink-0 text-orange-600" />
            <span className="flex-1">
              {ncPorRevisar.length === 1 ? 'La sucursal informó 1 nota de crédito para revisar' : `Las sucursales informaron ${ncPorRevisar.length} notas de crédito para revisar`}
            </span>
            <ChevronDown className={`h-4 w-4 transition ${verNc ? 'rotate-180' : ''}`} />
          </button>
          <p className="mt-0.5 text-xs text-orange-800">Esas facturas no salen acá hasta que confirmes la anulación o indiques que no corresponde.</p>
          {verNc && (
            <ul className="mt-2 divide-y divide-orange-200 border-t border-orange-200">
              {ncPorRevisar.map((c) => (
                <li key={c.id} className="flex flex-wrap items-baseline gap-x-2 py-1.5">
                  <button type="button" onClick={() => abrirLegajo(c.id)} className="font-semibold text-marca hover:underline">
                    {formatoComprobante(c)}
                  </button>
                  <span className="text-orange-900">
                    {c.sucursal} · {compania(c.aseguradoraId)?.nombre ?? c.aseguradoraId} · {formatoFecha(c.anulacionInformada!.fecha)} · {c.anulacionInformada!.motivo}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Búsqueda y exportar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Buscar por número, siniestro, patente o sucursal"
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/20"
          />
        </label>
        <span className="text-sm text-slate-600">
          <strong>{filas.length}</strong> {filas.length === 1 ? 'factura' : 'facturas'} · {formatoPesos(filas.reduce((t, c) => t + c.total, 0))}
        </span>
        <button type="button" onClick={exportar} className={boton}>
          <Download className="h-4 w-4 text-marca" /> Exportar a Excel
        </button>
      </div>

      {mensaje && !grupo && (
        <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${mensaje.error ? 'border-sem-amarillo/40 bg-amber-50 text-amber-950' : 'border-esmeralda/30 bg-esmeralda/5 text-teal-900'}`}>{mensaje.texto}</div>
      )}

      {/* Una fila por compañía; al tocarla se abre su pantalla */}
      <div className="space-y-2">
        {grupos.map(({ a, id, via, dividida, lista, plataforma }) => {
          const mipymes = lista.filter((c) => esMipyme(c)).length
          const reenvios = lista.filter((c) => c.reenviar).length
          const tomadas = lista.filter((c) => ocupadaPor(c)).length
          return (
            <button
              key={id}
              type="button"
              onClick={() => setAbierta(id)}
              className="group flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-200 border-l-[6px] border-l-marca bg-white px-4 py-3 text-left shadow-sm transition hover:shadow-md"
            >
              <span className="w-12 shrink-0 text-2xl font-extrabold tabular-nums">{lista.length}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-bold">
                  {a?.nombre ?? id}
                  {dividida && <span className="font-semibold text-slate-500">· {NOMBRE_VIA[via].toLowerCase()}</span>}
                  {plataforma && <span className="font-semibold text-slate-500">· {plataforma.nombre}</span>}
                  {mipymes > 0 && <EtiquetaMipyme texto={`${mipymes} MiPyME`} />}
                  {reenvios > 0 && <span className="rounded bg-sem-rojo/10 px-1.5 py-0.5 text-[11px] font-bold text-red-800">{reenvios} reenvío{reenvios === 1 ? '' : 's'}</span>}
                  {tomadas > 0 && <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">{tomadas} en curso por otra persona</span>}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-slate-500">
                  <IconoVia via={via} />
                  {NOMBRE_VIA[via]}
                </span>
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{formatoPesos(lista.reduce((t, c) => t + c.total, 0))}</span>
              <span className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-marca group-hover:underline sm:inline-flex">
                Abrir <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          )
        })}
        {grupos.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {texto ? 'Sin facturas con esa búsqueda.' : 'Sin facturas para presentar.'}
          </p>
        )}
      </div>

      {presentadasHoy.length > 0 && (
        <div className="mt-6">
          <button type="button" onClick={() => setVerHoy(!verHoy)} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:underline">
            <ChevronRight className={`h-4 w-4 transition ${verHoy ? 'rotate-90' : ''}`} /> Presentadas hoy ({presentadasHoy.length})
          </button>
          {verHoy && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {presentadasHoy.map(({ c, e }) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="min-w-0">
                    <button type="button" onClick={() => abrirLegajo(c.id)} className="font-semibold text-marca hover:underline">
                      {formatoComprobante(c)}
                    </button>
                    <span className="text-slate-600"> · {compania(c.aseguradoraId)?.nombre ?? c.aseguradoraId}{c.siniestro ? ` · ${c.siniestro}` : ''}</span>
                    <span className="block text-xs text-slate-500">
                      {e.texto} · {e.autor}
                    </span>
                  </span>
                  <DeshacerPresentacion c={c} compacto onListo={(t, error) => setMensaje({ texto: `${formatoComprobante(c)}: ${t}`, error })} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Pantalla de una compañía: elegir, descargar, enviar y marcar */}
      {grupo &&
        (() => {
          const { a, id, via, dividida, lista, plataforma } = grupo
          // las que todavía se están reservando no cuentan: no se puede hacer nada con ellas hasta que el servidor confirme
          const elegidasAca = elegidasDe(lista).filter((c) => !reservando.has(c.id))
          // El siniestro sin guiones ni ceros adelante, para que coincidan aunque estén escritos distinto
          const claveSiniestro = (t: string | null | undefined) => String(t ?? '').replace(/\D/g, '').replace(/^0+/, '')
          const porSiniestro = new Map<string, number>()
          for (const c of lista) {
            const k = claveSiniestro(c.siniestro)
            if (k) porSiniestro.set(k, (porSiniestro.get(k) ?? 0) + 1)
          }
          const busca = buscarAca.trim().toLowerCase()
          const buscaNumero = claveSiniestro(busca)
          const vista = busca
            ? lista.filter(
                (c) =>
                  (!!buscaNumero && claveSiniestro(c.siniestro).includes(buscaNumero)) ||
                  [formatoComprobante(c), c.siniestro, c.patente, c.ref, c.sucursal].join(' ').toLowerCase().includes(busca),
              )
            : lista
          const disponibles = vista.filter((c) => !ocupadaPor(c))
          const todas = disponibles.length > 0 && disponibles.every((c) => elegidas.has(c.id))
          return (
            <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-noche/40 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="titulo-compania">
              <div className="flex w-full max-w-6xl flex-col overflow-hidden bg-fondo shadow-2xl sm:rounded-2xl">
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
                  <button type="button" onClick={() => setAbierta(null)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-marca hover:bg-fondo">
                    <ArrowLeft className="h-4 w-4" /> Presentar
                  </button>
                  <div className="min-w-0 flex-1">
                    <h2 id="titulo-compania" className="font-extrabold">
                      {a?.nombre ?? id}
                      {dividida && ` · ${via === 'ambas' && seEligeLaVia(plataforma ?? a) ? 'falta elegir por dónde va' : NOMBRE_VIA[via].toLowerCase()}`}
                      {plataforma && ` · ${plataforma.nombre}`} · {lista.length} {lista.length === 1 ? 'factura' : 'facturas'}
                    </h2>
                    {(plataforma ?? a) ? <ContactosCompania a={(plataforma ?? a)!} via={via} /> : null}
                  </div>
                  <button type="button" onClick={() => setAbierta(null)} aria-label="Cerrar" className="rounded-lg p-1.5 hover:bg-fondo">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Acciones sobre las elegidas */}
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
                  <span className="text-sm text-slate-600">
                    {elegidasAca.length ? (
                      <>
                        <strong>{elegidasAca.length}</strong> elegidas · {formatoPesos(elegidasAca.reduce((t, c) => t + c.total, 0))}
                      </>
                    ) : (
                      'Ninguna elegida'
                    )}
                  </span>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Desplegable
                      disabled={!elegidasAca.length || descargando === id}
                      clase={boton}
                      etiqueta={
                        <>
                          <Download className="h-4 w-4 text-marca" /> {descargando === id ? 'Preparando…' : 'Descargar'}
                        </>
                      }
                      opciones={[
                        { texto: 'Cada PDF por separado', onElegir: () => descargar(id, elegidasAca, false, Number((plataforma ?? a)?.pesoMaximoMb) || 10) },
                        { texto: 'Factura y orden en un solo PDF', onElegir: () => descargar(id, elegidasAca, true, Number((plataforma ?? a)?.pesoMaximoMb) || 10) },
                      ]}
                    />
                    {via !== 'portal' && (
                      <button type="button" disabled={!elegidasAca.length} onClick={() => armarMails(a, via, elegidasAca, plataforma)} className={boton}>
                        <Mail className="h-4 w-4 text-marca" /> Enviar por mail
                      </button>
                    )}
                    {(() => {
                      const pasar = a ? [...(plataforma ? [null] : []), ...otrasPlataformas(a, aseguradoras).filter((p) => p.id !== plataforma?.id)] : []
                      const mas = [
                        ...(via !== 'mail' ? [{ texto: 'Siniestro no habilitado', onElegir: () => armarMails(a, via, elegidasAca, plataforma, 'siniestro') }] : []),
                        ...pasar.map((p) => ({ texto: `Pasar a ${p?.nombre ?? a?.nombre}`, onElegir: () => pasarA(a, elegidasAca, p) })),
                        // Las que van por una u otra según la orden (La Caja): se cambia por dónde van
                        ...(seEligeLaVia(plataforma ?? a)
                          ? (['mail', 'portal'] as const)
                              .filter((v) => v !== via)
                              .map((v) => ({ texto: v === 'mail' ? 'Van por mail' : 'Van por plataforma', onElegir: () => cambiarVia(elegidasAca, v) }))
                          : []),
                      ]
                      return mas.length ? <Desplegable disabled={!elegidasAca.length} clase={boton} etiqueta={<>Más</>} opciones={mas} /> : null
                    })()}
                    <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
                    <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value || hoy)} className={claseSelect} aria-label="Fecha de presentación" />
                    {via === 'ambas' && seEligeLaVia(plataforma ?? a) ? (
                      // Va por una u otra según la orden, y todavía no se eligió: primero hay que elegir
                      <div className="inline-flex items-center overflow-hidden rounded-lg border border-orange-300 bg-orange-50 text-sm font-semibold text-orange-900" role="group" aria-label="Por dónde va">
                        <span className="px-2.5 text-xs">Según la orden, va:</span>
                        {(['mail', 'portal'] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            disabled={!elegidasAca.length}
                            onClick={() => cambiarVia(elegidasAca, v)}
                            className="inline-flex items-center gap-1.5 border-l border-orange-200 px-3 py-1.5 hover:bg-orange-100 disabled:opacity-50"
                          >
                            {v === 'mail' ? <Mail className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />} {v === 'mail' ? 'Por mail' : 'Por plataforma'}
                          </button>
                        ))}
                      </div>
                    ) : via === 'ambas' ? (
                      <div className="inline-flex items-center overflow-hidden rounded-lg bg-marca text-sm font-semibold text-white" role="group" aria-label="Marcar como hecho">
                        <span className="px-2.5 text-xs font-semibold text-white/80">Marcar:</span>
                        <button
                          type="button"
                          disabled={!elegidasAca.length}
                          onClick={() => marcarPaso(a, elegidasAca, 'mail', plataforma)}
                          title="El mail ya salió. Queda presentada cuando también esté marcada la plataforma"
                          className="inline-flex items-center gap-1.5 border-l border-white/20 px-3 py-1.5 hover:bg-marca-oscuro disabled:opacity-50"
                        >
                          <Mail className="h-4 w-4" /> Mail
                        </button>
                        <button
                          type="button"
                          disabled={!elegidasAca.length}
                          onClick={() => marcarPaso(a, elegidasAca, 'plataforma', plataforma)}
                          title="Ya está subida. Queda presentada cuando también esté marcado el mail"
                          className="inline-flex items-center gap-1.5 border-l border-white/20 px-3 py-1.5 hover:bg-marca-oscuro disabled:opacity-50"
                        >
                          <MonitorUp className="h-4 w-4" /> Plataforma
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!elegidasAca.length}
                        onClick={() => marcarPresentadas(a, via, elegidasAca, plataforma)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-marca px-3 py-1.5 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50"
                      >
                        <CalendarCheck className="h-4 w-4" /> Marcar como presentadas
                      </button>
                    )}
                  </div>
                </div>

                {mensaje && (
                  <div className={`border-b px-6 py-2 text-sm ${mensaje.error ? 'border-sem-amarillo/40 bg-amber-50 text-amber-950' : 'border-esmeralda/30 bg-esmeralda/5 text-teal-900'}`}>{mensaje.texto}</div>
                )}

                <div className="flex-1 overflow-y-auto p-3 sm:p-6">
                  <div className="mb-3 flex flex-wrap items-center gap-3">
                    <label className="relative min-w-0 flex-1 basis-64">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={buscarAca}
                        onChange={(e) => setBuscarAca(e.target.value)}
                        placeholder="Buscar por siniestro, número o patente"
                        className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/20"
                      />
                    </label>
                    {busca && (
                      <span className="text-sm text-slate-600">
                        {vista.length} de {lista.length} ·{' '}
                        <button type="button" onClick={() => setBuscarAca('')} className="font-semibold text-marca hover:underline">
                          Ver todas
                        </button>
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-[13px]">
                      <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="w-10 px-4 py-2">
                            <input type="checkbox" aria-label="Elegir todas" checked={todas} onChange={(e) => elegirTodas(vista, e.target.checked)} />
                          </th>
                          <th className="px-2 py-2">Comprobante</th>
                          <th className="hidden px-2 py-2 sm:table-cell">Sucursal</th>
                          <th className="hidden px-2 py-2 md:table-cell">Siniestro</th>
                          <th className="px-2 py-2 text-right">Total</th>
                          <th className="hidden px-2 py-2 md:table-cell">Doc. aprobada</th>
                          <th className="hidden px-4 py-2 text-right sm:table-cell" title="Días hábiles desde la factura">Días háb.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {vista.map((c) => {
                          const otra = ocupadaPor(c)
                          const pares = porSiniestro.get(claveSiniestro(c.siniestro)) ?? 0
                          return (
                            <tr key={c.id} onClick={() => abrirLegajo(c.id)} className={`cursor-pointer hover:bg-marca/5 ${otra ? 'bg-slate-50 text-slate-400' : ''}`}>
                              <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>
                                <input type="checkbox" aria-label="Elegir esta factura" disabled={!!otra} checked={elegidas.has(c.id)} onChange={() => alternar(c.id)} />
                              </td>
                              <td className="px-2 py-2 font-medium sm:whitespace-nowrap">
                                {formatoComprobante(c)}
                                {esMipyme(c) && (
                                  <span className="ml-1.5">
                                    <EtiquetaMipyme chica />
                                  </span>
                                )}
                                {c.reenviar && <span className="ml-1.5 rounded bg-sem-rojo/10 px-1 text-[11px] font-bold text-red-800">Reenvío</span>}
                                {via === 'ambas' && c.pasos?.mail && !c.pasos.plataforma && (
                                  <span className="ml-1.5 rounded bg-orange-500/10 px-1 text-[11px] font-semibold text-orange-800">Mail enviado · falta la plataforma</span>
                                )}
                                {via === 'ambas' && c.pasos?.plataforma && !c.pasos.mail && (
                                  <span className="ml-1.5 rounded bg-orange-500/10 px-1 text-[11px] font-semibold text-orange-800">Subida · falta el mail</span>
                                )}
                                {otra && <span className="ml-1.5 rounded bg-sky-500/10 px-1 text-[11px] font-semibold text-sky-800">La está presentando {otra}</span>}
                                {reservando.has(c.id) && <span className="ml-1.5 text-[11px] text-slate-500">Reservando…</span>}
                                {/* en el celular, la sucursal va debajo del número */}
                                <span className="block text-xs font-normal text-slate-500 sm:hidden">
                                  {c.sucursal} · {diasHabiles(c.fecha, hoy)} días hábiles
                                </span>
                              </td>
                              <td className="hidden whitespace-nowrap px-2 py-2 sm:table-cell">{c.sucursal}</td>
                              <td className="hidden whitespace-nowrap px-2 py-2 text-slate-600 md:table-cell">
                                {c.siniestro}
                                {pares > 1 && !busca && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setBuscarAca(c.siniestro)
                                    }}
                                    title="Ver solo las de este siniestro"
                                    className="ml-1.5 rounded bg-slate-500/10 px-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-500/20"
                                  >
                                    {pares} con este siniestro
                                  </button>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{formatoPesos(c.total)}</td>
                              <td className="hidden whitespace-nowrap px-2 py-2 md:table-cell">{formatoFecha(c.fechaAprobacion ?? null)}</td>
                              <td className="hidden px-4 py-2 text-right tabular-nums sm:table-cell">{diasHabiles(c.fecha, hoy)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )
        })()}

      {mails && <EnviarPorMail {...mails} fecha={fecha} onCerrar={() => setMails(null)} />}
    </>
  )
}

/**
 * Los mails y enlaces de la compañía, a mano para presentar (y para reclamar). Se cambian en
 * Ajustes → Compañías; acá solo se usan: abrir la plataforma, copiar un mail o escribirle.
 */
const esEnlaceDeConsulta = (nombre: string) => /retenc|pagos|cobros|consulta/i.test(nombre)

/** Presentar: solo por dónde se presenta (la plataforma o los mails). El resto, en Compañías. */
function ContactosCompania({ a, via }: { a: Aseguradora; via: Via }) {
  const [copiado, setCopiado] = useState<string | null>(null)
  const copiar = async (texto: string) => {
    try {
      if (!(await copiarTexto(texto))) throw new Error('No se pudo copiar')
      setCopiado(texto)
      window.setTimeout(() => setCopiado(null), 1500)
    } catch {
      // sin portapapeles: queda el mail a la vista para copiarlo a mano
    }
  }
  // Solo lo que sirve para esta vía (si son las dos, todo). Los enlaces para consultar retenciones o
  // pagos no son para presentar: no se muestran acá (siguen en la ficha de la compañía)
  const enlaces = via === 'mail' ? [] : enlacesDe(a.portalUrl).filter((e) => !esEnlaceDeConsulta(e.nombre))
  const mails = via === 'portal' ? [] : separarLista(a.email)
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
      <span className="font-semibold text-slate-600">{NOMBRE_VIA[via]}:</span>
      {enlaces.map((e) => (
        <a
          key={e.url}
          href={e.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-marca/30 bg-marca/5 px-2 py-0.5 font-semibold text-marca hover:bg-marca/10"
        >
          {enlaces.length > 1 || e.nombre !== 'Plataforma' ? e.nombre : 'Abrir la plataforma'} <ExternalLink className="h-3 w-3" />
        </a>
      ))}
      {mails.map((m) => (
        <span key={m} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1">
          <a href={`mailto:${m}`} className="text-noche hover:underline">
            {m}
          </a>
          <button type="button" onClick={() => void copiar(m)} className="rounded-full p-0.5 text-slate-400 hover:bg-fondo hover:text-marca" title="Copiar">
            {copiado === m ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </span>
      ))}
      {!enlaces.length && !mails.length && <span className="text-amber-700">Sin mails ni enlaces cargados (Compañías)</span>}
    </div>
  )
}

const aBytes = (b64: string) => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}
const aBase64 = (bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** Un botón que abre una lista corta de opciones (se cierra al elegir o al tocar afuera). */
function Desplegable({ etiqueta, opciones, disabled, clase }: { etiqueta: ReactNode; opciones: { texto: string; onElegir: () => void }[]; disabled?: boolean; clase: string }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const cerrar = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', cerrar)
    return () => document.removeEventListener('mousedown', cerrar)
  }, [abierto])
  return (
    <div ref={ref} className="relative">
      <button type="button" disabled={disabled} onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className={clase}>
        {etiqueta} <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>
      {abierto && !disabled && (
        <div className="absolute right-0 z-20 mt-1 min-w-full whitespace-nowrap rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {opciones.map((o) => (
            <button
              key={o.texto}
              type="button"
              onClick={() => {
                setAbierto(false)
                o.onElegir()
              }}
              className="block w-full px-3 py-1.5 text-left hover:bg-fondo"
            >
              {o.texto}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function IconoVia({ via }: { via: Via }) {
  if (via === 'portal') return <MonitorUp className="h-3.5 w-3.5" />
  if (via === 'mail') return <Mail className="h-3.5 w-3.5" />
  return (
    <>
      <Mail className="h-3.5 w-3.5" />
      <MonitorUp className="h-3.5 w-3.5" />
    </>
  )
}

/**
 * Presentar por mail: un mail por factura desde la cuenta de CobroSync (cobranzas), a los mails de
 * presentación de la compañía, con sus PDF adjuntos. Antes de mandar se ve a quién, el asunto y qué va.
 */
function EnviarPorMail({
  a,
  plataforma,
  via,
  lista,
  fecha,
  onCerrar,
  modo = 'presentar',
}: {
  a: Aseguradora | undefined
  plataforma?: Aseguradora
  via: Via
  lista: Comprobante[]
  fecha: string
  onCerrar: () => void
  modo?: 'presentar' | 'siniestro'
}) {
  const { fuente, refrescarComprobantes, datos } = useApp()
  const siniestro = modo === 'siniestro'
  // Mail y plataforma: el mail es solo el primer paso
  const dosPasos = !siniestro && via === 'ambas'
  const para = separarLista(siniestro ? (plataforma ?? a)?.mailSiniestros : (plataforma ?? a)?.email)
  const otrasDeLaCompania = otrasPlataformas(a, datos?.aseguradoras ?? [])
  const [enviando, setEnviando] = useState(false)
  const [resultados, setResultados] = useState<Map<string, { ok: boolean; error?: string }> | null>(null)
  const sinPdf = (c: Comprobante) => !c.documentos.some((d) => d.url || d.adjuntos?.some((x) => x.url))
  // El mail que se ve abierto (el primero, de entrada): para revisar exactamente lo que sale
  const [abierto, setAbierto] = useState<string | null>(lista[0]?.id ?? null)
  // Mails editados a mano antes de enviar (por factura); los demás van con el texto predeterminado
  const [editados, setEditados] = useState<Map<string, { asunto: string; texto: string }>>(new Map())
  // Unos segundos para arrepentirse antes de que salgan los mails
  const margen = useConMargen()
  const editar = (id: string, m: { asunto: string; texto: string } | null) =>
    setEditados((x) => {
      const n = new Map(x)
      if (m) n.set(id, m)
      else n.delete(id)
      return n
    })
  // Siniestro no habilitado: el nombre de la plataforma donde no figura (se recuerda por compañía)
  const claveNombre = `cobrosync.plataformaSiniestro.${(plataforma ?? a)?.id ?? ''}`
  const [nombrePlataforma, setNombrePlataforma] = useState(() => {
    try {
      const guardado = localStorage.getItem(claveNombre)
      if (guardado) return guardado
    } catch {
      /* sin almacenamiento */
    }
    if (plataforma) return plataforma.nombre
    return enlacesDe(a?.portalUrl).find((e) => !esEnlaceDeConsulta(e.nombre) && !/^Plataforma( \d+)?$/.test(e.nombre))?.nombre ?? ''
  })
  // Siniestro no habilitado: imágenes que se suman a cada mail (la captura del error), con el botón o pegándolas
  const [imagenes, setImagenes] = useState<Map<string, File[]>>(new Map())
  const sumarImagenes = (id: string, archivos: File[]) => {
    const validas = archivos.filter((f) => f.type.startsWith('image/'))
    if (!validas.length) return
    setImagenes((m) => new Map(m).set(id, [...(m.get(id) ?? []), ...validas].slice(0, 5)))
  }
  const quitarImagen = (id: string, i: number) => setImagenes((m) => new Map(m).set(id, (m.get(id) ?? []).filter((_, j) => j !== i)))
  // Los PDF que van adjuntos: cada archivo una vez (la factura y la orden en el mismo PDF van juntas)
  const adjuntos = (c: Comprobante) => {
    const vistos = new Map<string, string>()
    for (const d of c.documentos) {
      if (d.estado === 'faltante') continue
      // Siniestro no habilitado: va solo la factura
      if (siniestro && d.tipo !== 'factura') continue
      const partes = d.adjuntos?.length ? d.adjuntos : d.url ? [{ url: d.url, archivo: d.archivo ?? '' }] : []
      for (const x of partes) if (x.url && !vistos.has(x.url)) vistos.set(x.url, x.archivo || `${formatoComprobante(c)}.pdf`)
    }
    return [...vistos.entries()]
  }
  const [achicando, setAchicando] = useState<string | null>(null)
  async function enviar() {
    setEnviando(true)
    try {
      if (siniestro) {
        try {
          localStorage.setItem(claveNombre, nombrePlataforma.trim())
        } catch {
          /* sin almacenamiento */
        }
      }
      const conImagenes: Record<string, { nombre: string; tipo: string; base64: string }[]> = {}
      if (siniestro) {
        for (const [id, archivos] of imagenes) {
          if (archivos.length) conImagenes[id] = await Promise.all(archivos.map(async (f, i) => ({ nombre: f.name && f.name !== 'image.png' ? f.name : `captura${archivos.length > 1 ? `-${i + 1}` : ''}.png`, tipo: f.type || 'image/png', base64: aBase64(new Uint8Array(await f.arrayBuffer())) })))
        }
      }
      // Los mails que se editaron a mano antes de enviar
      const editadosParaEnviar = Object.fromEntries([...editados].filter(([id]) => lista.some((c) => c.id === id)))
      const r = siniestro
        ? await avisarSiniestroEnGoogle(
            lista.map((c) => c.id),
            nombrePlataforma.trim(),
            conImagenes,
            editadosParaEnviar,
          )
        : await presentarPorMailEnGoogle(
            lista.map((c) => c.id),
            fecha,
            dosPasos,
            undefined,
            editadosParaEnviar,
          )
      refrescarComprobantes(r.comprobantes)
      const todos = new Map<string, { ok: boolean; error?: string }>(r.resultados.map((x) => [x.id, x]))
      setResultados(new Map(todos))
      // Los que pasan los 20 MB del mail: se achican acá (las imágenes escaneadas) y se mandan así; en Drive quedan como están
      const pesados = r.resultados.filter((x) => 'pesado' in x && x.pesado)
      for (const p of pesados) todos.set(p.id, { ok: false, error: 'Pesan más de 20 MB: achicando…' })
      setResultados(new Map(todos))
      for (const [i, p] of pesados.entries()) {
        const c = lista.find((x) => x.id === p.id)
        setAchicando(`Achicando los PDF de ${c ? formatoComprobante(c) : 'la factura'}${pesados.length > 1 ? ` (${i + 1} de ${pesados.length})` : ''}…`)
        try {
          const { archivos } = await listarDocumentosDeGoogle([p.id])
          const porArchivo = Math.floor((15 * 1024 * 1024) / Math.max(1, archivos.length))
          const achicados: { nombre: string; base64: string }[] = []
          for (const x of archivos) {
            const d = await bajarDocumentoDeGoogle(x.id)
            let bytes = aBytes(d.base64)
            if (bytes.length > porArchivo) bytes = await comprimirPdf(bytes, porArchivo).catch(() => bytes)
            achicados.push({ nombre: d.nombre || x.nombre, base64: aBase64(bytes) })
          }
          const r2 = await presentarPorMailEnGoogle([p.id], fecha, dosPasos, { [p.id]: achicados }, Object.fromEntries([...editados].filter(([id]) => id === p.id)))
          refrescarComprobantes(r2.comprobantes)
          for (const x of r2.resultados) todos.set(x.id, x.ok ? { ...x, error: undefined } : x)
        } catch (e) {
          todos.set(p.id, { ok: false, error: e instanceof Error ? e.message : String(e) })
        }
        setResultados(new Map(todos))
      }
      setAchicando(null)
    } catch (e) {
      setResultados(new Map(lista.map((c) => [c.id, { ok: false, error: e instanceof Error ? e.message : String(e) }])))
    } finally {
      setEnviando(false)
    }
  }
  const salieron = resultados ? [...resultados.values()].filter((x) => x.ok).length : 0
  return (
    <>
      <div className="fixed inset-0 z-50 bg-noche/40" onClick={() => !enviando && onCerrar()} aria-hidden="true" />
      <div
        className="fixed inset-x-0 top-6 z-50 mx-auto flex max-h-[90vh] w-[min(46rem,95vw)] flex-col rounded-xl bg-white shadow-2xl"
        role="dialog"
        aria-label={siniestro ? 'Siniestro no habilitado' : 'Enviar por mail'}
        onPaste={(e) => {
          // Una captura pegada (Ctrl+V) va al mail que está abierto
          if (!siniestro || resultados || !abierto) return
          const archivos = [...e.clipboardData.files]
          if (archivos.some((f) => f.type.startsWith('image/'))) {
            e.preventDefault()
            sumarImagenes(abierto, archivos)
          }
        }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <h2 className="text-lg font-extrabold">
              {siniestro ? 'Siniestro no habilitado' : 'Enviar por mail'} · {(plataforma ?? a)?.nombre ?? 'la compañía'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {siniestro
                ? 'Un mail por factura, desde la cuenta de Cobranzas, con la factura adjunta, para que habiliten el siniestro en la plataforma. Las facturas quedan en pausa: cuando lo habiliten, se reanudan desde Seguimiento → En pausa y vuelven a Presentar.'
                : dosPasos
                  ? 'Un mail por factura, desde la cuenta de Cobranzas, con sus PDF adjuntos. Queda marcado el mail: se dan por presentadas cuando también se marquen subidas a la plataforma.'
                  : `Un mail por factura, desde la cuenta de Cobranzas, con sus PDF adjuntos. Quedan presentadas el ${formatoFecha(fecha)}.`}
            </p>
            <p className="mt-1 text-sm">
              Para:{' '}
              {para.length ? (
                <strong>{para.join(', ')}</strong>
              ) : (
                <span className="font-semibold text-amber-700">
                  {siniestro ? 'falta a quién avisar (Compañías → "Si el siniestro no está habilitado, avisar a")' : 'la compañía no tiene mails para presentar (Compañías)'}
                </span>
              )}
            </p>
            {siniestro && (
              <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">Plataforma donde no figura:</span>
                <input
                  value={nombrePlataforma}
                  onChange={(e) => setNombrePlataforma(e.target.value)}
                  disabled={enviando || !!resultados}
                  placeholder="Por ejemplo, Grant"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm focus:border-marca focus:outline-none"
                />
              </label>
            )}
            {!siniestro && !plataforma && otrasDeLaCompania.length > 0 && (
              <p className="mt-2 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-950">
                {a?.nombre} también se presenta por <strong>{otrasDeLaCompania.map((p) => p.nombre).join(', ')}</strong>. Si alguna va por ahí, cerrá y pasala antes con <strong>Más → Pasar a {otrasDeLaCompania[0].nombre}</strong>.
              </p>
            )}
          </div>
          <button type="button" disabled={enviando} onClick={onCerrar} className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo hover:text-noche" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5">
          {lista.map((c) => {
            const r = resultados?.get(c.id)
            const mail = siniestro ? armarMailSiniestro(datos?.meta.plantillaSiniestro, c, a, nombrePlataforma) : armarMailPresentacion(datos?.meta.plantillaPresentacion, c, a)
            const abierta = abierto === c.id
            return (
              <li key={c.id} className="py-2.5 text-sm">
                <button type="button" onClick={() => setAbierto(abierta ? null : c.id)} className="flex w-full items-start justify-between gap-3 text-left">
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {formatoComprobante(c)} <span className="text-xs font-normal text-marca">{abierta ? 'Ocultar el mail' : editados.has(c.id) ? 'Ver el mail (editado)' : 'Ver o editar el mail'}</span>
                    </div>
                    {!abierta && <div className="truncate text-xs text-slate-500">{mail.asunto}</div>}
                  </div>
                  <div className="shrink-0 text-right text-xs">
                    {r ? (
                      r.ok ? <span className="font-semibold text-teal-700">{siniestro ? 'Enviado · en pausa' : dosPasos ? 'Mail enviado' : 'Enviada'}</span> : <span className="font-semibold text-red-800">{r.error}</span>
                    ) : siniestro ? (
                      !c.siniestro ? (
                        <span className="font-semibold text-amber-700">Sin siniestro</span>
                      ) : (
                        !adjuntos(c).length && <span className="font-semibold text-amber-700">Sin PDF de la factura</span>
                      )
                    ) : sinPdf(c) ? (
                      <span className="font-semibold text-amber-700">Sin PDF</span>
                    ) : null}
                  </div>
                </button>
                {abierta && (
                  <dl className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-fondo p-3 text-xs">
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 font-semibold text-slate-500">Para</dt>
                      <dd>{para.join(', ') || '—'}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 font-semibold text-slate-500">Asunto</dt>
                      {editados.has(c.id) ? (
                        <dd className="flex-1">
                          <input
                            value={editados.get(c.id)!.asunto}
                            onChange={(e) => editar(c.id, { ...editados.get(c.id)!, asunto: e.target.value })}
                            aria-label="Asunto del mail"
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-semibold"
                          />
                        </dd>
                      ) : (
                        <dd className="font-semibold">{mail.asunto}</dd>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 font-semibold text-slate-500">Adjuntos</dt>
                      <dd>
                        {adjuntos(c).length
                          ? adjuntos(c).map(([url, nombre]) => (
                              <a key={url} href={url} target="_blank" rel="noreferrer" className="mr-2 inline-flex items-center gap-1 text-marca hover:underline">
                                {nombre} <ExternalLink className="h-3 w-3" />
                              </a>
                            ))
                          : '—'}
                      </dd>
                    </div>
                    {siniestro && (
                      <div className="flex gap-2">
                        <dt className="w-16 shrink-0 font-semibold text-slate-500">Imágenes</dt>
                        <dd className="space-y-1">
                          {(imagenes.get(c.id) ?? []).map((f, i) => (
                            <span key={i} className="mr-2 inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                              {f.name || 'captura.png'}
                              {!resultados && (
                                <button type="button" onClick={() => quitarImagen(c.id, i)} aria-label="Quitar la imagen" className="text-slate-400 hover:text-red-700">
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </span>
                          ))}
                          {!resultados && (
                            <span className="block text-slate-500">
                              <label className="cursor-pointer font-semibold text-marca hover:underline">
                                Agregar una imagen
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  className="hidden"
                                  onChange={(e) => {
                                    sumarImagenes(c.id, [...(e.target.files ?? [])])
                                    e.target.value = ''
                                  }}
                                />
                              </label>{' '}
                              o pegá una captura con Ctrl+V (opcional)
                            </span>
                          )}
                        </dd>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 font-semibold text-slate-500">Texto</dt>
                      {editados.has(c.id) ? (
                        <dd className="flex-1">
                          <textarea
                            value={editados.get(c.id)!.texto}
                            onChange={(e) => editar(c.id, { ...editados.get(c.id)!, texto: e.target.value })}
                            rows={Math.max(6, editados.get(c.id)!.texto.split('\n').length + 1)}
                            aria-label="Texto del mail"
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1"
                          />
                        </dd>
                      ) : (
                        <dd className="whitespace-pre-wrap">{mail.texto}</dd>
                      )}
                    </div>
                    {!resultados && (
                      <div className="flex gap-3 pl-[4.5rem]">
                        {editados.has(c.id) ? (
                          <button type="button" onClick={() => editar(c.id, null)} className="font-semibold text-slate-600 hover:underline">
                            Volver al texto predeterminado
                          </button>
                        ) : (
                          <button type="button" onClick={() => editar(c.id, { asunto: mail.asunto, texto: mail.texto })} className="font-semibold text-marca hover:underline">
                            Editar el mail
                          </button>
                        )}
                        {editados.has(c.id) && <span className="text-slate-500">Va como lo dejes acá (solo este mail).</span>}
                      </div>
                    )}
                  </dl>
                )}
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 p-4">
          {resultados ? (
            <>
              <span className="mr-auto text-sm text-slate-600">
                {achicando ?? `${salieron} de ${lista.length} ${siniestro ? (lista.length === 1 ? 'avisada' : 'avisadas') : lista.length === 1 ? 'enviada' : 'enviadas'}`}
              </span>
              <button type="button" disabled={!!achicando} onClick={onCerrar} className="rounded-lg bg-marca px-3 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
                Listo
              </button>
            </>
          ) : fuente.tipo !== 'google' ? (
            <span className="text-sm text-slate-600">El envío funciona en la versión conectada a la cuenta de la empresa.</span>
          ) : (
            <>
              {margen.faltan !== null && (
                <button type="button" onClick={margen.cancelar} className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">
                  Cancelar
                </button>
              )}
              <button
                type="button"
                disabled={enviando || margen.faltan !== null || !para.length || (siniestro && !nombrePlataforma.trim())}
                onClick={() => margen.pedir(() => void enviar())}
                className="inline-flex items-center gap-1.5 rounded-lg bg-marca px-3 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-60"
              >
                <Mail className="h-4 w-4" /> {enviando ? 'Enviando…' : margen.faltan !== null ? `Se envía en ${margen.faltan}…` : `Enviar ${lista.length} ${lista.length === 1 ? 'mail' : 'mails'}`}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}
