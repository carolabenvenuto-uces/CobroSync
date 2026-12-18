/**
 * Estado global de la app (lo que comparten todas las pantallas):
 * - los datos cargados
 * - el rol activo (Sucursal, Cobranzas, Gerencia) y la persona que "usa" la demo
 * - los filtros del encabezado (sucursal y mes)
 *
 * React Context evita pasar estos valores "a mano" de componente en componente.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AreaEvento, Aseguradora, TipoDocumento, Comprobante, DatosApp, DocumentoEnEspera, Evento, Rol, Sucursal } from '../domain/tipos'
import { unirEnEspera } from '../domain/espera'
import { cambiarDatos, conOtroSiniestro, documentosDe, tareaDeLaSucursal, moverDocumento as moverDocumentoEntreFacturas, noSePuedeMover } from '../domain/revision'
import { anioDe, diffDias, mesDe } from '../lib/fechas'
import { cargarDatos } from '../services/datos'
import {
  aplicarCambiosEnGoogle,
  cargarDesdeGoogle,
  conectadoAGoogle,
  guardarAjustesEnGoogle,
  marcarLeidasEnGoogle,
  obtenerCambiosDeGoogle,
  fijarSoloMirar,
  subirAGoogle,
  subirEnEsperaEnGoogle,
  marcarEsperaAsociadaEnGoogle,
  corregirEsperaEnGoogle,
  moverArchivosEnGoogle,
  renombrarPorSiniestroEnGoogle,
  tomarFacturaEnGoogle,
  tomarFacturasEnGoogle,
  completarComprobante,
  descartarEsperaEnGoogle,
  type Cambio,
  type UsuarioGoogle,
} from '../services/google'
import type { ResultadoImportacion } from '../services/planilla'
import { PARAMETROS_INICIALES, type ParametrosImpacto } from '../domain/impacto'
import { estadoReclamo, finDeEspera, NOMBRE_ESTADO_RECLAMO } from '../domain/reclamos'
import { configurarPlazos, plazosActuales, type Ajustes } from '../domain/plazos'
import { configurarTextos, textoAviso } from '../domain/textos'

export const TODAS_LAS_SUCURSALES = 'Todas'

export const NOMBRE_ROL: Record<Rol, string> = {
  sucursal: 'Sucursal',
  auditoria: 'Cobranzas',
  gerencia: 'Gerencia',
}

/** Pantalla de inicio de cada rol (la ruta /app muestra una distinta según el rol). */
export const INICIO_ROL: Record<Rol, string> = {
  sucursal: '/app',
  auditoria: '/app',
  gerencia: '/app',
}


/** Aviso para una persona: a Cobranzas (para = 'auditoria'), a Gerencia (para = 'gerencia') o a una sucursal (para = su nombre). */
export interface Notificacion {
  id: string
  para: string
  fecha: string
  texto: string
  comprobanteId: string
  leida: boolean
  /** avisos que se juntan: a Gerencia (crítica, pedido de apoyo) y a Cobranzas (documentos subidos en el día) */
  clase?: 'critica' | 'escalar' | 'subidas' | 'plazo' | 'gerencia_general'
  sucursal?: string
  /** id de la compañía (los pedidos de apoyo se agrupan por compañía) */
  compania?: string
  /** facturas que junta un aviso agrupado */
  facturas?: string[]
  /** si está, al tocar el aviso se abre esta pantalla en vez de una factura */
  ruta?: string
  /** para la sucursal: rechazo (hay que reemplazar algo), documentación (falta o vence) o mensaje */
  tema?: 'rechazo' | 'documentacion' | 'mensaje'
  /** para la sucursal: el rechazo o el pedido ya se resolvió (pasa a "Resueltas", no cuenta como sin leer) */
  resuelta?: boolean
}

/**
 * A Gerencia le llega un aviso por sucursal y por tipo, no uno por factura:
 * "Alvarez Thomas: 15 facturas pasaron a documentación crítica". Al tocarlo se abre la lista.
 * A Cobranzas, lo subido por cada sucursal en el día llega en un solo aviso con la lista de facturas.
 */
export function agruparGerencia(lista: Notificacion[], nombresCompanias: Record<string, string> = {}): Notificacion[] {
  const grupos = new Map<string, Notificacion>()
  const resto: Notificacion[] = []
  for (const n of lista) {
    const agrupable =
      (n.para === 'gerencia' && (n.clase === 'critica' ? !!n.sucursal : n.clase === 'escalar' && !!n.compania)) ||
      (n.para === 'auditoria' && n.clase === 'subidas' && !!n.sucursal) ||
      n.clase === 'plazo' ||
      n.clase === 'gerencia_general'
    if (!agrupable) {
      resto.push(n)
      continue
    }
    // Lo crítico se agrupa por sucursal; los pedidos de apoyo, por compañía; lo subido, por sucursal y día
    const clave =
      n.clase === 'critica'
        ? `critica|${n.sucursal}`
        : n.clase === 'escalar'
          ? `escalar|${n.compania}`
          : n.clase === 'plazo' || n.clase === 'gerencia_general'
            ? `${n.clase}|${n.para}|${n.fecha}`
            : `subidas|${n.sucursal}|${n.fecha}`
    const g = grupos.get(clave)
    const facturas = [...new Set([...(g?.facturas ?? []), ...(n.facturas ?? [n.comprobanteId])])]
    const fecha = g && g.fecha > n.fecha ? g.fecha : n.fecha
    const cant = facturas.length
    // Una sola factura subida en el día: queda el aviso de esa factura, tal cual
    if ((n.clase === 'subidas' || n.clase === 'plazo' || n.clase === 'gerencia_general') && cant === 1) {
      grupos.set(clave, { ...n, facturas })
      continue
    }
    const compania = nombresCompanias[n.compania ?? ''] ?? 'una compañía'
    // Escrito como lo que Gerencia tiene que hacer (el texto se cambia en Ajustes)
    const texto =
      n.clase === 'critica'
        ? textoAviso('critica', { sucursal: n.sucursal, cantidad: cant, dias: plazosActuales().criticaComun })
        : n.clase === 'escalar'
          ? textoAviso('apoyo', { compania, cantidad: cant })
          : n.clase === 'plazo'
            ? `${cant} facturas pasaron el plazo sin legajo completo: se incluyen en el resumen del viernes para el gerente de la sucursal.`
            : n.clase === 'gerencia_general'
              ? `${cant} facturas pasaron los ${plazosActuales().criticaComun} días sin legajo completo: se avisó a la gerencia general.`
              : `Documentación subida en ${cant} facturas. Quedan para revisar en Control diario.`
    const ruta =
      n.clase === 'critica'
        ? `/app/pendientes?sucursal=${encodeURIComponent(n.sucursal ?? '')}&estado=Cr%C3%ADtica`
        : n.clase === 'escalar'
          ? `/app/reclamos?compania=${encodeURIComponent(n.compania ?? '')}&estado=${encodeURIComponent(NOMBRE_ESTADO_RECLAMO.escalar)}`
          : undefined
    grupos.set(clave, {
      ...(g ?? n),
      // el id cambia cuando el grupo suma facturas: así vuelve a aparecer como no leído
      id: `g-${clave}-${fecha}-${cant}`,
      fecha,
      texto,
      facturas,
      ruta,
      // un aviso nuevo dentro del grupo lo vuelve a marcar como no leído
      leida: (g?.leida ?? true) && n.leida,
    })
  }
  return [...resto, ...grupos.values()].sort((a, b) => b.fecha.localeCompare(a.fecha))
}

/**
 * Las novedades de los últimos días de la demo arrancan como notificaciones sin leer:
 * 3 días para Cobranzas y sucursales; 14 para Gerencia, que recibe menos avisos.
 */
function notificacionesIniciales(d: DatosApp, leidas: Set<string> = new Set()): Notificacion[] {
  // Los textos y plazos de estos datos (todavía no se guardaron en el estado)
  configurarPlazos(d.meta.plazos, d.aseguradoras)
  configurarTextos(d.meta.textos)
  const lista: Notificacion[] = []
  for (const c of d.comprobantes) {
    // Sin respuesta a 3 reclamos: Cobranzas pide apoyo a Gerencia desde que terminó la espera
    if (estadoReclamo(c, d.meta.fechaCorte) === 'escalar') {
      const desde = finDeEspera(c) ?? d.meta.fechaCorte
      if (diffDias(desde, d.meta.fechaCorte) <= 14) {
        lista.push({ id: `${c.id}|apoyo|${desde}`, para: 'gerencia', clase: 'escalar', sucursal: c.sucursal, compania: c.aseguradoraId, fecha: desde, comprobanteId: c.id, leida: false, texto: '' })
      }
    }
    for (const e of c.eventos) {
      const dias = diffDias(e.fecha, d.meta.fechaCorte)
      for (const n of crearNotificaciones(c, e)) {
        if (dias <= (n.para === 'gerencia' ? 14 : 3)) lista.push(n)
      }
    }
  }
  // Hasta 40 por destinatario, las más nuevas primero
  const porDestinatario = new Map<string, number>()
  return conLeidas(agruparGerencia(lista, nombresDe(d)), leidas)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .filter((n) => {
      const cant = (porDestinatario.get(n.para) ?? 0) + 1
      porDestinatario.set(n.para, cant)
      return cant <= 40
    })
}

const nombresDe = (d: DatosApp | null | undefined): Record<string, string> =>
  Object.fromEntries((d?.aseguradoras ?? []).map((a) => [a.id, a.nombre]))

/** Marca como leídas las notificaciones que la persona ya leyó (en cualquier computadora). */
function conLeidas(lista: Notificacion[], leidas: Set<string>): Notificacion[] {
  return lista.map((n) => (leidas.has(n.id) ? { ...n, leida: true } : n))
}

/** Huella corta de un texto, para que cada notificación tenga siempre el mismo id. */
function huella(texto: string): string {
  let h = 5381
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/**
 * Cada movimiento le avisa al otro lado: lo de la sucursal a Cobranzas y al revés.
 * A Gerencia le llegan solo los escalamientos: documentación crítica (más de 21 días)
 * y facturas vencidas con 3 reclamos sin respuesta.
 */
function crearNotificaciones(c: Comprobante, e: Evento): Notificacion[] {
  const numero = `${c.tipo} E ${c.puntoVenta}-${c.numero}`
  const id = `${c.id}|${e.fecha}|${e.tipo}|${huella(e.texto)}`
  const base = () => ({ id: `${id}|${lista.length}`, fecha: e.fecha, comprobanteId: c.id, leida: false })
  const lista: Notificacion[] = []
  // Nota interna de Cobranzas: no le avisa a nadie
  if (e.interno) return lista
  // Lo que sube la sucursal se junta en un aviso por sucursal y por día (ver agruparGerencia);
  // lo demás (notas de crédito, compromisos, respuestas) llega de a uno
  if (e.area === 'sucursal') {
    const subida = e.tipo === 'subida'
    lista.push({ ...base(), para: 'auditoria', ...(subida ? { clase: 'subidas' as const, sucursal: c.sucursal } : {}), texto: `${c.sucursal} · ${numero}: ${e.texto}` })
  }
  // A la sucursal le llega solo lo que le pide algo: los rechazos (de documentación, de Cobranzas o de la
  // compañía), los pedidos de Cobranzas y los mensajes que Cobranzas le escribe en la conversación.
  // Nada más: ni aprobaciones, ni datos corregidos, ni avisos de plazo (eso ya se ve en Mis facturas)
  if (e.area === 'auditoria') {
    // "Cobranzas pasó … a la FC …" (versión anterior lo guardaba como rechazo): lo resolvió Cobranzas, no le pide nada
    const rechazo = (e.tipo === 'rechazo' && !/^Cobranzas pasó /.test(e.texto)) || /^Pedido de Cobranzas/.test(e.texto)
    if (rechazo || e.escrito) lista.push({ ...base(), para: c.sucursal, tema: rechazo ? 'rechazo' : 'mensaje', texto: `Cobranzas · ${numero}: ${e.texto}` })
  }
  if (e.area === 'sistema' && /gerencia general/i.test(e.texto)) {
    lista.push({ ...base(), para: 'gerencia', clase: 'critica', sucursal: c.sucursal, texto: `Documentación crítica · ${c.sucursal} · ${numero}` })
  }
  // Los pedidos de apoyo a Gerencia no salen de un movimiento: salen del estado de la factura
  // (3 reclamos y pasó la semana sin respuesta). Ver notificacionesIniciales.
  return lista
}

interface EstadoApp {
  datos: DatosApp | null
  error: string | null
  rol: Rol
  setRol: (rol: Rol) => void
  sucursal: string
  setSucursal: (sucursal: string) => void
  anio: number
  mes: number
  setMes: (mes: number) => void
  /** nombre de quien está usando la demo según el rol */
  usuario: string
  /** "hoy" de la demo */
  hoy: string
  /** En la demo los cambios viven en memoria: al recargar la página se pierden. */
  actualizarComprobante: (id: string, cambios: Partial<Comprobante>) => void
  agregarComprobante: (comprobante: Comprobante) => void
  /** facturas nuevas de Quiter: antes de agregarlas, cada una toma sus PDF en espera; devuelve cuántas se unieron */
  agregarDelErp: (nuevas: Comprobante[]) => number
  /** PDF de una factura de hoy (todavía no cargada), hasta que se cargue el Excel de Quiter */
  subirEnEspera: (puntoVenta: number, numero: number, tipo: DocumentoEnEspera['tipo'], siniestro: string, archivo: File) => Promise<void>
  descartarEspera: (id: string) => Promise<void>
  /** Facturas que cambió el servidor directamente (por ejemplo, al presentarlas por mail) */
  refrescarComprobantes: (lista: Comprobante[]) => void
  /** saca de la pantalla los comprobantes eliminados por error */
  quitarComprobantes: (ids: string[]) => void
  /** Cobranzas corrige el número mal tipeado de un PDF en espera (si la factura ya está, se une sola) */
  corregirEspera: (id: string, puntoVenta: number, numero: number) => Promise<void>
  /** Revisar: toma la factura (si otra persona de Cobranzas la tiene, no) */
  tomarParaRevisar: (id: string) => Promise<{ tomada: boolean; por?: string }>
  /** Presentar: reserva (y suelta) facturas en el servidor; devuelve las que ya tenía otra persona */
  reservarFacturas: (ids: string[], soltar?: string[]) => Promise<Record<string, string>>
  /** Presentar: quién tiene reservada cada factura (de todos; llega con la consulta de cambios) */
  reservas: Record<string, { por: string; hasta: string }>
  /** una pantalla pide consultar los cambios cada 10 segundos mientras está abierta */
  consultaRapida: (activar: boolean) => void
  /** Cobranzas corrige el siniestro y la patente (si cambia el siniestro, también el nombre de los PDF) */
  corregirDatos: (id: string, siniestro: string, patente: string) => Promise<void>
  /** Cobranzas pasa un documento a la factura que corresponde (también en el Drive) */
  moverDocumento: (origenId: string, tipo: TipoDocumento, destinoId: string) => Promise<void>
  /** reemplaza los datos de las compañías (por ejemplo, al cargar la pestaña CP de la planilla) */
  actualizarAseguradoras: (aseguradoras: Aseguradora[]) => void
  /** Cambia datos de una compañía sobre lo último que hay en pantalla (no sobre una copia vieja) */
  cambiarAseguradora: (id: string, cambios: Partial<Aseguradora>) => void
  /** Ajustes (Cobranzas): plazos, compañías que reciben FCE y avisos por mail */
  guardarAjustes: (ajustes: Ajustes) => Promise<void>
  /** Agrega un evento a la conversación del legajo, firmado por el usuario actual. */
  /** `escrito`: lo escribió una persona en la conversación (a la sucursal le avisa); `interno`: nota de Cobranzas que la sucursal no ve */
  registrarEvento: (id: string, tipo: Evento['tipo'], texto: string, escrito?: boolean, interno?: boolean) => void
  /** tasa y objetivo de días para el informe de impacto económico */
  parametros: ParametrosImpacto
  setParametros: (p: ParametrosImpacto) => void
  /** la factura abierta en el panel lateral (desde cualquier pantalla) */
  legajoAbierto: string | null
  abrirLegajo: (id: string | null) => void
  /** notificaciones para quien está usando la demo */
  misNotificaciones: Notificacion[]
  marcarLeida: (id: string) => void
  marcarTodasLeidas: () => void
  /** de dónde salen los datos: la demo o la planilla que cargó el usuario (solo en memoria) */
  fuente: { tipo: 'demo' } | { tipo: 'planilla'; archivo: string; filas: number } | { tipo: 'google'; email: string }
  /** con Google: si los últimos cambios ya se guardaron */
  guardado: { estado: 'ok' | 'guardando' | 'error'; mensaje?: string }
  /** sube un archivo de la factura: a Drive con Google; en la demo solo registra el nombre */
  /** siniestro: el que se conoce al subir (aunque no esté en este PDF), para el nombre del archivo en Drive */
  subirDocumento: (id: string, tipo: TipoDocumento | 'documentacion', archivo: File, siniestro?: string) => Promise<{ archivo: string; url?: string }>
  usarPlanilla: (resultado: ResultadoImportacion, archivo: string) => void
  usarDemo: () => void
  /** demo: si ya se eligió con qué usuario entrar (con Google siempre es true) */
  sesionIniciada: boolean
  iniciarSesion: (rol: Rol, sucursal?: string) => void
  cerrarSesion: () => void
  /** con Google: salió de CobroSync (sin cerrar su cuenta de Google); se muestra la pantalla de salida */
  salio: boolean
  volverAEntrar: () => void
  /** con Google: la cuenta con la que se entró */
  cuenta: UsuarioGoogle | null
  /** Cobranzas que además escanea la documentación de una sucursal (la suya); null si no */
  sucursalPropia: string | null
  /** la administradora (Carola): Ajustes y la vista de los demás. Mientras mira como otro, es false */
  administradora: boolean
  /** la cuenta es de la administradora, aunque esté mirando como otro */
  esCuentaAdministradora: boolean
  /** sucursal que además ve el control de las compañías de todo el grupo (o la vista que lo simula) */
  veCompanias: boolean
  /** la administradora mirando la plataforma como otro rol o sucursal (solo para mirar); null si es su vista */
  vista: Vista | null
  verComo: (vista: Vista | null) => void
}

/** Cómo ve la plataforma otro usuario: un rol y, si es una sucursal, cuál. */
export interface Vista {
  rol: Rol
  sucursal?: string
  /** la sucursal con el control de las compañías ("Sucursal + compañías") */
  veCompanias?: boolean
}

/** Mientras la administradora mira como otro, no se guarda nada. */
export const TEXTO_SOLO_MIRAR = 'Estás viendo la plataforma como otro usuario: solo para mirar, no se guarda nada. Volvé a tu vista para hacer cambios.'

const CLAVE_SESION = 'cobrosync-sesion-demo'
/** La sesión de la demo se recuerda mientras la pestaña está abierta (si el navegador lo permite). */
function leerSesion(): { rol: Rol; sucursal: string } | null {
  try {
    const v = sessionStorage.getItem(CLAVE_SESION)
    return v ? (JSON.parse(v) as { rol: Rol; sucursal: string }) : null
  } catch {
    return null
  }
}
function guardarSesion(v: { rol: Rol; sucursal: string } | null) {
  try {
    if (v) sessionStorage.setItem(CLAVE_SESION, JSON.stringify(v))
    else sessionStorage.removeItem(CLAVE_SESION)
  } catch {
    // sin almacenamiento disponible: la sesión dura hasta recargar
  }
}

const AppContext = createContext<EstadoApp | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [datos, setDatos] = useState<DatosApp | null>(null)
  // Los plazos se aplican antes de que cualquier pantalla calcule el semáforo
  configurarPlazos(datos?.meta.plazos, datos?.aseguradoras ?? [])
  configurarTextos(datos?.meta.textos)
  const [error, setError] = useState<string | null>(null)
  const [rolPropio, setRolInterno] = useState<Rol>('auditoria')
  const [vista, setVista] = useState<Vista | null>(null)
  const vistaRef = useRef<Vista | null>(null)
  vistaRef.current = vista
  const rol = vista?.rol ?? rolPropio
  const [sucursal, setSucursal] = useState(TODAS_LAS_SUCURSALES)
  const [mes, setMes] = useState(10)
  const [anio, setAnio] = useState(2026)
  const [parametros, setParametros] = useState<ParametrosImpacto>(PARAMETROS_INICIALES)
  const [fuente, setFuente] = useState<EstadoApp['fuente']>({ tipo: 'demo' })
  const [legajoAbierto, setLegajoAbierto] = useState<string | null>(null)
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([])
  const [usuarioGoogle, setUsuarioGoogle] = useState<UsuarioGoogle | null>(null)
  const [sesionDemo, setSesionDemo] = useState(() => leerSesion() !== null)
  const [guardado, setGuardado] = useState<EstadoApp['guardado']>({ estado: 'ok' })
  // Con Google: cambios que falta guardar, la última consulta al servidor y las notificaciones leídas
  const cola = useRef<Cambio[]>([])
  // Lo que se está mandando ahora y cuándo cambió cada factura en esta pantalla: una consulta que salió
  // antes trae la factura como estaba y no tiene que pisar lo que se acaba de hacer (por ejemplo, aprobar)
  const enVuelo = useRef(new Set<string>())
  const ultimoCambioLocal = useRef(new Map<string, number>())
  const enviando = useRef(false)
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)
  const marcaServidor = useRef('')
  const leidas = useRef(new Set<string>())
  const datosRef = useRef<DatosApp | null>(null)
  datosRef.current = datos

  const cargarDemo = useCallback(() => {
    // Abierta desde Google Apps Script: los datos y el rol vienen de la cuenta de la empresa
    if (conectadoAGoogle()) {
      cargarDesdeGoogle()
        .then(({ usuario: u, datos: d, ahora, leidas: yaLeidas }) => {
          marcaServidor.current = ahora
          leidas.current = new Set(yaLeidas)
          setDatos(d)
          setUsuarioGoogle(u)
          setRolInterno(u.rol)
          setSucursal(u.rol === 'sucursal' && u.sucursal ? u.sucursal : TODAS_LAS_SUCURSALES)
          setAnio(anioDe(d.meta.fechaCorte))
          setMes(mesDe(d.meta.fechaCorte))
          setFuente({ tipo: 'google', email: u.email })
          setNotificaciones(notificacionesIniciales(d, leidas.current))
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      return
    }
    cargarDatos()
      .then((d) => {
        setDatos(d)
        setAnio(anioDe(d.meta.fechaCorte))
        setMes(mesDe(d.meta.fechaCorte))
        setFuente({ tipo: 'demo' })
        setNotificaciones(notificacionesIniciales(d))
        const sesion = leerSesion()
        if (sesion) {
          setRolInterno(sesion.rol)
          setSucursal(sesion.rol === 'sucursal' ? sesion.sucursal : TODAS_LAS_SUCURSALES)
        } else setSucursal(TODAS_LAS_SUCURSALES)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  useEffect(() => {
    cargarDemo()
  }, [cargarDemo])

  const usarPlanilla = useCallback((resultado: ResultadoImportacion, archivo: string) => {
    setDatos(resultado.datos)
    setAnio(anioDe(resultado.datos.meta.fechaCorte))
    setMes(resultado.ultimoMes)
    setSucursal(TODAS_LAS_SUCURSALES)
    setFuente({ tipo: 'planilla', archivo, filas: resultado.filasLeidas })
    setNotificaciones([])
  }, [])

  // Una persona de sucursal solo ve su sucursal: si estaba en "Todas", elige la primera.
  // Al volver a Cobranzas o Gerencia, el filtro vuelve a "Todas".
  const setRol = useCallback(
    (nuevo: Rol) => {
      // Con Google el rol lo define la cuenta de la empresa: no se puede cambiar
      if (usuarioGoogle) return
      setRolInterno(nuevo)
      guardarSesion({ rol: nuevo, sucursal: nuevo === 'sucursal' ? (sucursal === TODAS_LAS_SUCURSALES ? (datos?.meta.sucursales[0]?.nombre ?? '') : sucursal) : TODAS_LAS_SUCURSALES })
      if (nuevo === 'sucursal' && sucursal === TODAS_LAS_SUCURSALES && datos) {
        setSucursal(datos.meta.sucursales[0].nombre)
      } else if (nuevo !== 'sucursal' && rol === 'sucursal') {
        setSucursal(TODAS_LAS_SUCURSALES)
      }
    },
    [sucursal, datos, rol, usuarioGoogle],
  )

  const iniciarSesion = useCallback(
    (nuevo: Rol, suc?: string) => {
      const sucursalElegida = nuevo === 'sucursal' ? (suc ?? datos?.meta.sucursales[0]?.nombre ?? TODAS_LAS_SUCURSALES) : TODAS_LAS_SUCURSALES
      setRolInterno(nuevo)
      setSucursal(sucursalElegida)
      setSesionDemo(true)
      guardarSesion({ rol: nuevo, sucursal: sucursalElegida })
    },
    [datos],
  )
  // Con Google no se cierra la cuenta (cerraría también el mail y el Drive): solo se sale de CobroSync
  const [salio, setSalio] = useState(false)
  const volverAEntrar = useCallback(() => setSalio(false), [])
  const cerrarSesion = useCallback(() => {
    if (conectadoAGoogle()) {
      setSalio(true)
      setLegajoAbierto(null)
      return
    }
    setSesionDemo(false)
    guardarSesion(null)
    setLegajoAbierto(null)
  }, [])

  const sucursalActual: Sucursal | undefined = datos?.meta.sucursales.find((s) => s.nombre === sucursal)
  const usuario = usuarioGoogle
    ? usuarioGoogle.nombre
    : rol === 'sucursal' ? (sucursalActual?.personas[0] ?? 'Sucursal') : rol === 'auditoria' ? 'Carola B.' : 'Gerencia'
  const hoy = datos?.meta.fechaCorte ?? ''

  // ── Guardado en Google ──
  // Cada cambio se manda por separado (campos, documentos que cambiaron, mensaje nuevo) y el
  // servidor lo aplica sobre lo que hay guardado en ese momento: dos personas no se pisan.

  /** Reemplaza facturas con la versión del servidor (salvo las que tienen cambios sin guardar). */
  const aplicarDelServidor = useCallback((lista: Comprobante[], avisar: boolean, pedidoEn?: number) => {
    const previas = new Map((datosRef.current?.comprobantes ?? []).map((c) => [c.id, c]))
    const pendientes = new Set(cola.current.map((op) => op.id))
    // (la consulta de cada minuto tampoco pisa lo que se está mandando ni lo que cambió después de pedirla)
    if (pedidoEn !== undefined) {
      enVuelo.current.forEach((id) => pendientes.add(id))
      ultimoCambioLocal.current.forEach((t, id) => t >= pedidoEn && pendientes.add(id))
    }
    // Siempre completas: si llegan con campos vacíos omitidos, la factura no pasa los filtros y desaparece un momento
    const vigentes = lista.map(completarComprobante).filter((c) => !pendientes.has(c.id))
    if (vigentes.length === 0) return
    if (avisar) {
      // Mensajes nuevos de otras personas → notificaciones
      const nuevas = vigentes.flatMap((c) => {
        const antes = previas.get(c.id)?.eventos.length ?? 0
        return c.eventos.slice(antes).flatMap((e) => crearNotificaciones(c, e))
      })
      if (nuevas.length) {
        setNotificaciones((l) => {
          const ids = new Set(l.map((n) => n.id))
          return conLeidas(agruparGerencia([...nuevas.filter((n) => !ids.has(n.id)), ...l], nombresDe(datosRef.current)), leidas.current)
        })
      }
    }
    const porId = new Map(vigentes.map((c) => [c.id, c]))
    setDatos((actual) => {
      if (!actual) return actual
      const existentes = new Set(actual.comprobantes.map((c) => c.id))
      return {
        ...actual,
        comprobantes: [
          ...actual.comprobantes.map((c) => porId.get(c.id) ?? c),
          ...vigentes.filter((c) => !existentes.has(c.id)),
        ],
      }
    })
  }, [])

  const enviarCambios = useCallback(() => {
    if (enviando.current || cola.current.length === 0) return
    const lote = cola.current.splice(0)
    enviando.current = true
    enVuelo.current = new Set(lote.map((op) => op.id))
    setGuardado({ estado: 'guardando' })
    aplicarCambiosEnGoogle(lote)
      .then((r) => {
        // Lo rechazado vuelve como está guardado (la pantalla vuelve atrás) y no traba lo demás
        aplicarDelServidor(r.comprobantes, false)
        if (r.errores?.length) setGuardado({ estado: 'error', mensaje: r.errores[0].mensaje })
        else setGuardado({ estado: cola.current.length ? 'guardando' : 'ok' })
      })
      .catch(() => {
        // Sin conexión o Google no respondió: se reintenta solo
        cola.current.unshift(...lote)
        setGuardado({ estado: 'error', mensaje: 'Sin conexión. Se reintenta solo en unos segundos; conviene no cerrar la página.' })
        temporizador.current = setTimeout(enviarCambios, 15_000)
      })
      .finally(() => {
        enviando.current = false
        enVuelo.current = new Set()
        if (cola.current.length) temporizador.current = setTimeout(enviarCambios, 300)
      })
  }, [aplicarDelServidor])

  const encolar = useCallback(
    (op: Cambio) => {
      if (!usuarioGoogle) return
      // Cada cambio con su identificador: si el envío se reintenta, el servidor no lo repite
      cola.current.push({ ...op, opId: op.opId ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` })
      ultimoCambioLocal.current.set(op.id, Date.now())
      if (temporizador.current) clearTimeout(temporizador.current)
      temporizador.current = setTimeout(enviarCambios, 300)
    },
    [usuarioGoogle, enviarCambios],
  )

  /** Con la vista de otro usuario no se guarda nada: avisa y devuelve true. */
  const soloMirar = useCallback(() => {
    if (!vistaRef.current) return false
    setGuardado({ estado: 'error', mensaje: TEXTO_SOLO_MIRAR })
    return true
  }, [])

  const actualizarComprobante = useCallback(
    (id: string, cambios: Partial<Comprobante>) => {
      if (soloMirar()) return
      const previo = datosRef.current?.comprobantes.find((c) => c.id === id)
      const { documentos, ...campos } = cambios
      // Solo los documentos que realmente cambiaron
      // Con el estado que tenían en pantalla: si mientras tanto otra persona lo cambió (por ejemplo, lo
      // aprobó), el servidor no lo pisa
      const docsCambiados = documentos
        ?.filter((d) => JSON.stringify(d) !== JSON.stringify(previo?.documentos.find((x) => x.tipo === d.tipo)))
        .map((d) => ({ ...d, antes: previo?.documentos.find((x) => x.tipo === d.tipo)?.estado ?? ('faltante' as const) }))
      encolar({
        id,
        campos: Object.keys(campos).length ? campos : undefined,
        documentos: docsCambiados?.length ? docsCambiados : undefined,
      })
      setDatos((actual) =>
        actual
          ? { ...actual, comprobantes: actual.comprobantes.map((c) => (c.id === id ? { ...c, ...cambios } : c)) }
          : actual,
      )
    },
    [encolar, soloMirar],
  )

  const agregarComprobante = useCallback(
    (comprobante: Comprobante) => {
      if (soloMirar()) return
      encolar({ id: comprobante.id, nuevo: comprobante })
      setDatos((actual) => (actual ? { ...actual, comprobantes: [...actual.comprobantes, comprobante] } : actual))
    },
    [encolar, soloMirar],
  )

  const guardarAjustes = useCallback(async (a: Ajustes) => {
    if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
    if (conectadoAGoogle()) await guardarAjustesEnGoogle(a)
    const sinFce = new Set(a.companiasSinFce)
    // Las notificaciones de Gerencia se vuelven a escribir con los textos nuevos
    configurarTextos(a.textos)
    configurarPlazos(a.plazos, (datosRef.current?.aseguradoras ?? []).map((x) => ({ ...x, recibeFce: !sinFce.has(x.id) })))
    setNotificaciones((l) => agruparGerencia(l, nombresDe(datosRef.current)))
    setDatos((actual) =>
      actual
        ? {
            ...actual,
            // copia nueva de las facturas: así todas las pantallas recalculan con los plazos nuevos
            comprobantes: [...actual.comprobantes],
            aseguradoras: actual.aseguradoras.map((x) => ({ ...x, recibeFce: !sinFce.has(x.id) })),
            meta: { ...actual.meta, plazos: a.plazos, avisos: a.avisos, textos: a.textos, ...(a.informe ? { informe: a.informe } : {}), ...(a.plantillaPresentacion ? { plantillaPresentacion: a.plantillaPresentacion } : {}), ...(a.plantillaSiniestro ? { plantillaSiniestro: a.plantillaSiniestro } : {}), ...(a.plantillaReclamo ? { plantillaReclamo: a.plantillaReclamo } : {}) },
          }
        : actual,
    )
  }, [])

  const actualizarAseguradoras = useCallback(
    (aseguradoras: Aseguradora[]) => {
      if (soloMirar()) return
      setDatos((actual) => (actual ? { ...actual, aseguradoras } : actual))
    },
    [soloMirar],
  )
  const cambiarAseguradora = useCallback(
    (id: string, cambios: Partial<Aseguradora>) => {
      if (soloMirar()) return
      setDatos((actual) => (actual ? { ...actual, aseguradoras: actual.aseguradoras.map((x) => (x.id === id ? { ...x, ...cambios } : x)) } : actual))
    },
    [soloMirar],
  )

  const registrarEvento = useCallback(
    (id: string, tipo: Evento['tipo'], texto: string, escrito = false, interno = false) => {
      if (soloMirar()) return
      const area: AreaEvento = rol
      const evento: Evento = { fecha: hoy, autor: usuario, area, tipo, texto, ...(escrito ? { escrito } : {}), ...(interno ? { interno } : {}) }
      // Cada movimiento le avisa al otro lado: lo de la sucursal a Cobranzas y al revés
      const comprobante = datos?.comprobantes.find((c) => c.id === id)
      const avisos = comprobante ? crearNotificaciones(comprobante, evento) : []
      if (avisos.length) setNotificaciones((lista) => agruparGerencia([...avisos, ...lista], nombresDe(datos)))
      encolar({ id, evento: { tipo, texto, ...(escrito ? { escrito } : {}), ...(interno ? { interno } : {}) } })
      setDatos((actual) =>
        actual
          ? {
              ...actual,
              comprobantes: actual.comprobantes.map((c) => (c.id === id ? { ...c, eventos: [...c.eventos, evento] } : c)),
            }
          : actual,
      )
    },
    [rol, hoy, usuario, datos, encolar, soloMirar],
  )

  // Los eliminados por error (desde esta pantalla o desde la de otra persona)
  const quitarComprobantes = useCallback((ids: string[]) => {
    if (!ids.length) return
    const fuera = new Set(ids)
    setDatos((d) => (d && d.comprobantes.some((c) => fuera.has(c.id)) ? { ...d, comprobantes: d.comprobantes.filter((c) => !fuera.has(c.id)) } : d))
  }, [])

  const [reservas, setReservas] = useState<Record<string, { por: string; hasta: string }>>({})

  // Pantallas que piden consultar seguido (cada 10 segundos en lugar de cada minuto)
  const rapida = useRef(0)
  const consultaRapida = useCallback((activar: boolean) => {
    rapida.current = Math.max(0, rapida.current + (activar ? 1 : -1))
  }, [])

  // Con Google: cada minuto (y al volver a la pestaña) se traen los cambios de los demás
  useEffect(() => {
    if (!usuarioGoogle) return
    const consultar = () => {
      if (!marcaServidor.current) return
      const pedidoEn = Date.now()
      obtenerCambiosDeGoogle(marcaServidor.current)
        .then((r) => {
          marcaServidor.current = r.ahora
          aplicarDelServidor(r.comprobantes, true, pedidoEn)
          quitarComprobantes(r.eliminados ?? [])
          if (r.reservas) setReservas(r.reservas)
          // Si la página quedó abierta de un día para otro, los días se cuentan desde hoy
          const hoyServidor = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(r.ahora))
          setDatos((d) => (d && d.meta.fechaCorte !== hoyServidor ? { ...d, meta: { ...d.meta, fechaCorte: hoyServidor } } : d))
        })
        .catch(() => {
          // sin conexión por un momento: se vuelve a intentar en la próxima consulta
        })
    }
    // Cada 10 segundos se fija: consulta si pasó un minuto, o enseguida si hay una pantalla que lo pide
    // (Presentar con una compañía abierta: así se ve antes lo que tildó la otra persona)
    let ultima = Date.now()
    const intervalo = setInterval(() => {
      if (!rapida.current && Date.now() - ultima < 60_000) return
      ultima = Date.now()
      consultar()
      if (cola.current.length && !enviando.current) enviarCambios()
    }, 10_000)
    // Aviso si se cierra la página con cambios sin guardar
    const alSalir = (e: BeforeUnloadEvent) => {
      if (cola.current.length || enviando.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', alSalir)
    const alVolver = () => {
      if (document.visibilityState === 'visible') consultar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(intervalo)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('beforeunload', alSalir)
    }
  }, [usuarioGoogle, aplicarDelServidor, enviarCambios, quitarComprobantes])

  const subirEnEspera = useCallback(
    async (puntoVenta: number, numero: number, tipo: DocumentoEnEspera['tipo'], siniestro: string, archivo: File) => {
      if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
      const e: DocumentoEnEspera =
        fuente.tipo === 'google'
          ? await subirEnEsperaEnGoogle(puntoVenta, numero, tipo, siniestro, archivo)
          : { id: `esp-${Date.now()}-${Math.round(Math.random() * 1000)}`, sucursal, puntoVenta, numero, tipo, siniestro, archivo: archivo.name, url: URL.createObjectURL(archivo), subidoPor: usuario, fecha: hoy, nombreOriginal: archivo.name, asociado: null }
      setDatos((actual) => (actual ? { ...actual, enEspera: [...(actual.enEspera ?? []), e] } : actual))
    },
    [fuente.tipo, sucursal, usuario, hoy],
  )

  const descartarEspera = useCallback(
    async (id: string) => {
      if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
      if (fuente.tipo === 'google') await descartarEsperaEnGoogle(id)
      setDatos((actual) => (actual ? { ...actual, enEspera: (actual.enEspera ?? []).filter((e) => e.id !== id) } : actual))
    },
    [fuente.tipo],
  )

  const refrescarComprobantes = useCallback((lista: Comprobante[]) => aplicarDelServidor(lista, false), [aplicarDelServidor])

  const corregirEspera = useCallback(
    async (id: string, puntoVenta: number, numero: number) => {
      if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
      const actual = datosRef.current
      const e = actual?.enEspera?.find((x) => x.id === id)
      if (!actual || !e) return
      const suc = actual.meta.sucursales.find((s) => s.nombre === e.sucursal)
      const pvs = suc?.puntosVenta?.length ? suc.puntosVenta : suc ? [suc.puntoVenta] : []
      if (pvs.length && !pvs.includes(puntoVenta)) throw new Error(`El punto de venta ${puntoVenta} no es de ${e.sucursal}.`)
      const r = fuente.tipo === 'google' ? await corregirEsperaEnGoogle(id, puntoVenta, numero) : { archivo: e.archivo }
      // Queda en la conversación de la factura (al unirse, se ve por qué)
      const destino = actual.comprobantes.find((c) => c.tipo === (e.tipo === 'nc' ? 'NC' : 'FC') && c.puntoVenta === puntoVenta && c.numero === numero)
      if (destino) registrarEvento(destino.id, 'subida', `Cobranzas corrigió el número del PDF en espera: ${e.puntoVenta}-${e.numero} → ${puntoVenta}-${numero}`)
      setDatos((d) => (d ? { ...d, enEspera: (d.enEspera ?? []).map((x) => (x.id === id ? { ...x, puntoVenta, numero, archivo: r.archivo || x.archivo } : x)) } : d))
    },
    [fuente.tipo, registrarEvento],
  )

  const tomarParaRevisar = useCallback(
    async (id: string) => {
      if (vistaRef.current) return { tomada: true }
      const minutos = 15
      if (fuente.tipo === 'google') {
        const r = await tomarFacturaEnGoogle(id, minutos)
        // Lo que tiene el servidor, solo en pantalla (ya quedó guardado)
        if (r.atendiendo) setDatos((d) => (d ? { ...d, comprobantes: d.comprobantes.map((c) => (c.id === id ? { ...c, atendiendo: r.atendiendo } : c)) } : d))
        return r
      }
      const c = datosRef.current?.comprobantes.find((x) => x.id === id)
      const otra = c?.atendiendo && c.atendiendo.por !== usuario && new Date(c.atendiendo.hasta) > new Date() ? c.atendiendo.por : null
      if (otra) return { tomada: false, por: otra }
      actualizarComprobante(id, { atendiendo: { por: usuario, hasta: new Date(Date.now() + minutos * 60_000).toISOString() } })
      return { tomada: true }
    },
    [fuente.tipo, usuario, actualizarComprobante],
  )

  const reservarFacturas = useCallback(
    async (ids: string[], soltar: string[] = []): Promise<Record<string, string>> => {
      if (vistaRef.current || (!ids.length && !soltar.length)) return {}
      const minutos = 20
      if (fuente.tipo === 'google') {
        const r = await tomarFacturasEnGoogle(ids, minutos, soltar)
        // Lo que dijo el servidor, en pantalla (las reservas no van en la factura)
        setReservas((x) => {
          const n = { ...x, ...r.tomadas, ...r.deOtra }
          soltar.forEach((id) => delete n[id])
          return n
        })
        return Object.fromEntries(Object.entries(r.deOtra).map(([id, a]) => [id, a.por]))
      }
      const hasta = new Date(Date.now() + minutos * 60_000).toISOString()
      const deOtra: Record<string, string> = {}
      for (const id of ids) {
        const c = datosRef.current?.comprobantes.find((x) => x.id === id)
        const otra = c?.atendiendo && c.atendiendo.por !== usuario && new Date(c.atendiendo.hasta) > new Date() ? c.atendiendo.por : null
        if (otra) deOtra[id] = otra
        else actualizarComprobante(id, { atendiendo: { por: usuario, hasta } })
      }
      for (const id of soltar) actualizarComprobante(id, { atendiendo: null })
      return deOtra
    },
    [fuente.tipo, usuario, actualizarComprobante],
  )

  const corregirDatos = useCallback(
    async (id: string, siniestroTexto: string, patenteTexto: string) => {
      if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
      const c = datosRef.current?.comprobantes.find((x) => x.id === id)
      if (!c) return
      const r = cambiarDatos(c, siniestroTexto, patenteTexto)
      if (!r) return
      actualizarComprobante(id, r.campos)
      registrarEvento(id, r.evento.tipo, r.evento.texto)
      if (r.campos.siniestro === undefined) return
      // El siniestro también va en el nombre de los PDF (en el Drive y en CobroSync)
      const viejo = c.siniestro
      const nuevo = r.campos.siniestro
      const google = fuente.tipo === 'google'
      const nombres: Record<string, string> = {}
      if (google) {
        ;(await renombrarPorSiniestroEnGoogle(id, viejo, nuevo)).forEach((x) => {
          if (x.archivo) nombres[x.url] = x.archivo
        })
      }
      const nombre = (url: string | undefined, archivo: string) => (url && nombres[url]) || (google ? archivo : conOtroSiniestro(archivo, viejo, nuevo))
      const actual = datosRef.current?.comprobantes.find((x) => x.id === id)
      if (!actual) return
      const documentos = actual.documentos.map((d) =>
        d.archivo ? { ...d, archivo: nombre(d.url, d.archivo), adjuntos: d.adjuntos?.map((x) => ({ ...x, archivo: nombre(x.url, x.archivo) })) } : d,
      )
      if (JSON.stringify(documentos) !== JSON.stringify(actual.documentos)) actualizarComprobante(id, { documentos })
    },
    [fuente.tipo, actualizarComprobante, registrarEvento],
  )

  const moverDocumento = useCallback(
    async (origenId: string, tipo: TipoDocumento, destinoId: string) => {
      if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
      const lista = datosRef.current?.comprobantes ?? []
      const origen = lista.find((c) => c.id === origenId)
      const destino = lista.find((c) => c.id === destinoId)
      if (!origen) return
      const error = noSePuedeMover(origen, destino, tipo)
      if (error || !destino) throw new Error(error ?? 'No se encontró la factura.')
      const doc = documentosDe(origen).find((d) => d.tipo === tipo)
      const urls = [...new Set([doc?.url, ...(doc?.adjuntos ?? []).map((x) => x.url)].filter((u): u is string => !!u))]
      const archivos: Record<string, string> = {}
      if (fuente.tipo === 'google' && urls.length) {
        ;(await moverArchivosEnGoogle(origen.id, destino.id, urls)).forEach((x) => {
          if (x.archivo) archivos[x.url] = x.archivo
        })
      }
      const r = moverDocumentoEntreFacturas(origen, destino, tipo, hoy, archivos)
      actualizarComprobante(origen.id, r.origen.campos)
      registrarEvento(origen.id, r.origen.evento.tipo, r.origen.evento.texto)
      actualizarComprobante(destino.id, r.destino.campos)
      registrarEvento(destino.id, r.destino.evento.tipo, r.destino.evento.texto)
    },
    [fuente.tipo, hoy, actualizarComprobante, registrarEvento],
  )

  const agregarDelErp = useCallback(
    (nuevas: Comprobante[]) => {
      if (soloMirar()) return 0
      const { comprobantes, unidos } = unirEnEspera(nuevas, datosRef.current?.enEspera ?? [], hoy)
      comprobantes.forEach(agregarComprobante)
      if (unidos.length) {
        const ids = new Set(unidos.map((u) => u.id))
        setDatos((actual) => (actual ? { ...actual, enEspera: (actual.enEspera ?? []).filter((e) => !ids.has(e.id)) } : actual))
        if (fuente.tipo === 'google') marcarEsperaAsociadaEnGoogle(unidos).catch(() => {})
      }
      return new Set(unidos.map((u) => u.comprobanteId)).size
    },
    [agregarComprobante, hoy, fuente.tipo, soloMirar],
  )

  // PDF en espera cuya factura ya existe (por ejemplo, entró desde la planilla de control y no desde el
  // Excel de Quiter): se unen con la factura. Si a la factura ya no le faltaba ese documento, el PDF solo
  // deja de estar en espera. Lo hace Cobranzas al abrir CobroSync.
  useEffect(() => {
    if (rolPropio !== 'auditoria' || vista || !datos?.enEspera?.length) return
    const libres = datos.enEspera.filter((e) => !e.asociado)
    const unidos: { id: string; comprobanteId: string }[] = []
    datos.comprobantes.forEach((c) => {
      if (c.tipo !== 'FC' && c.tipo !== 'NC') return
      const { comprobantes: [unida], unidos: deEsta } = unirEnEspera([c], libres, hoy)
      if (!deEsta.length) return
      unidos.push(...deEsta)
      // Solo los documentos que todavía faltaban (o estaban observados): nunca se pisa uno aprobado o en revisión
      const documentos = c.documentos.length
        ? c.documentos.map((d) => (d.estado === 'faltante' || d.estado === 'observado' ? unida.documentos.find((x) => x.tipo === d.tipo) ?? d : d))
        : unida.documentos
      const cambio = JSON.stringify(documentos) !== JSON.stringify(c.documentos)
      if (cambio) {
        actualizarComprobante(c.id, {
          documentos,
          ...(c.siniestro ? {} : { siniestro: unida.siniestro }),
          ...(c.fechaDrive ? {} : { fechaDrive: unida.fechaDrive, subidoPor: unida.subidoPor }),
          ...(c.estado === 'pendiente_drive' ? { estado: 'en_gestion' as const } : {}),
        })
        registrarEvento(c.id, 'subida', `Se unió el PDF que la sucursal había subido antes de que se cargara la factura`)
      }
    })
    if (!unidos.length) return
    const ids = new Set(unidos.map((u) => u.id))
    setDatos((actual) => (actual ? { ...actual, enEspera: (actual.enEspera ?? []).filter((e) => !ids.has(e.id)) } : actual))
    if (fuente.tipo === 'google') marcarEsperaAsociadaEnGoogle(unidos).catch(() => {})
  }, [datos?.enEspera, datos?.comprobantes, rolPropio, vista, hoy, fuente.tipo, actualizarComprobante, registrarEvento])

  const subirDocumento = useCallback(
    async (id: string, tipo: TipoDocumento | 'documentacion', archivo: File, siniestro?: string) => {
      if (vistaRef.current) throw new Error(TEXTO_SOLO_MIRAR)
      // En la demo el archivo queda en el navegador, para poder abrirlo y revisarlo
      return fuente.tipo === 'google' ? subirAGoogle(id, tipo, archivo, siniestro ?? '') : { archivo: archivo.name, url: URL.createObjectURL(archivo) }
    },
    [fuente.tipo],
  )

  // La administradora: la cuenta marcada así en Usuarios (con Google); en la demo, Cobranzas
  const esCuentaAdministradora = usuarioGoogle ? !!usuarioGoogle.administradora : rolPropio === 'auditoria'
  const administradora = esCuentaAdministradora && !vista
  const veCompanias = rol === 'sucursal' && (vista ? !!vista.veCompanias : !!usuarioGoogle?.veCompanias)

  /** La administradora mira como otro rol o sucursal (o vuelve a su vista con null). */
  const verComo = useCallback(
    (v: Vista | null) => {
      if (!esCuentaAdministradora) return
      const nueva = v
      setVista(nueva)
      fijarSoloMirar(nueva ? TEXTO_SOLO_MIRAR : null)
      setSucursal(nueva?.rol === 'sucursal' && nueva.sucursal ? nueva.sucursal : TODAS_LAS_SUCURSALES)
      setLegajoAbierto(null)
      setGuardado({ estado: 'ok' })
    },
    [esCuentaAdministradora],
  )

  // En la demo, Cobranzas también escanea lo de Rocamora (como el sector real)
  const sucursalPropia =
    rol !== 'auditoria'
      ? null
      : usuarioGoogle
        ? (usuarioGoogle.sucursalPropia ?? null)
        : (datos?.meta.sucursales.find((s) => s.nombre === 'Rocamora')?.nombre ?? null)

  const destinatario = rol === 'sucursal' ? sucursal : rol
  const misNotificaciones = useMemo(() => {
    if (!destinatario) return []
    const porId = new Map((datos?.comprobantes ?? []).map((c) => [c.id, c]))
    return notificaciones
      .filter((n) => n.para === destinatario)
      .map((n) => {
        // A la sucursal: un rechazo o un pedido avisa mientras siga pendiente; si ya se resolvió,
        // queda en "Resueltas" (nada se borra: también sigue en la conversación de la factura)
        if (rol !== 'sucursal' || n.tema !== 'rechazo') return n
        const c = n.comprobanteId ? porId.get(n.comprobanteId) : undefined
        return c && tareaDeLaSucursal(c) ? n : { ...n, resuelta: true, leida: true }
      })
  }, [notificaciones, destinatario, rol, datos])
  // Las leídas se guardan en la cuenta (con Google): valen en cualquier computadora o celular
  const recordarLeidas = useCallback(
    (ids: string[]) => {
      // Mirando como otro: lo leído no se guarda en la cuenta
      if (vistaRef.current) return
      ids.forEach((id) => leidas.current.add(id))
      if (usuarioGoogle && ids.length) marcarLeidasEnGoogle(ids).catch(() => {})
    },
    [usuarioGoogle],
  )
  const marcarLeida = useCallback(
    (nid: string) => {
      recordarLeidas([nid])
      setNotificaciones((lista) => lista.map((n) => (n.id === nid ? { ...n, leida: true } : n)))
    },
    [recordarLeidas],
  )
  // Abrir una factura da por leídos sus avisos: si se resolvió entrando por otro lado (la tabla,
  // el buscador), la notificación no queda colgada como pendiente
  const abrirLegajo = useCallback(
    (id: string | null) => {
      setLegajoAbierto(id)
      if (!id) return
      const ids = notificaciones.filter((n) => n.para === destinatario && !n.leida && (n.comprobanteId === id || n.facturas?.length === 1 && n.facturas[0] === id)).map((n) => n.id)
      if (ids.length) {
        recordarLeidas(ids)
        setNotificaciones((lista) => lista.map((n) => (ids.includes(n.id) ? { ...n, leida: true } : n)))
      }
    },
    [notificaciones, destinatario, recordarLeidas],
  )

  const marcarTodasLeidas = useCallback(() => {
    recordarLeidas(notificaciones.filter((n) => n.para === destinatario && !n.leida).map((n) => n.id))
    setNotificaciones((lista) => lista.map((n) => (n.para === destinatario ? { ...n, leida: true } : n)))
  }, [destinatario, notificaciones, recordarLeidas])

  const valor = useMemo(
    () => ({
      datos,
      error,
      rol,
      setRol,
      sucursal,
      setSucursal,
      anio,
      mes,
      setMes,
      usuario,
      hoy,
      actualizarComprobante,
      agregarComprobante,
      agregarDelErp,
      subirEnEspera,
      descartarEspera,
      corregirEspera,
      refrescarComprobantes,
      quitarComprobantes,
      moverDocumento,
      corregirDatos,
      tomarParaRevisar,
      reservarFacturas,
      reservas,
      consultaRapida,
      actualizarAseguradoras,
      cambiarAseguradora,
      guardarAjustes,
      registrarEvento,
      parametros,
      setParametros,
      fuente,
      guardado,
      subirDocumento,
      usarPlanilla,
      usarDemo: cargarDemo,
      sesionIniciada: usuarioGoogle !== null || sesionDemo,
      iniciarSesion,
      cerrarSesion,
      salio,
      volverAEntrar,
      cuenta: usuarioGoogle,
      sucursalPropia,
      administradora,
      esCuentaAdministradora,
      veCompanias,
      vista,
      verComo,
      legajoAbierto,
      abrirLegajo,
      misNotificaciones,
      marcarLeida,
      marcarTodasLeidas,
    }),
    [
      datos,
      error,
      rol,
      setRol,
      sucursal,
      anio,
      mes,
      usuario,
      hoy,
      actualizarComprobante,
      agregarComprobante,
      agregarDelErp,
      subirEnEspera,
      descartarEspera,
      corregirEspera,
      refrescarComprobantes,
      quitarComprobantes,
      moverDocumento,
      corregirDatos,
      tomarParaRevisar,
      reservarFacturas,
      reservas,
      consultaRapida,
      actualizarAseguradoras,
      cambiarAseguradora,
      guardarAjustes,
      registrarEvento,
      parametros,
      fuente,
      guardado,
      subirDocumento,
      usarPlanilla,
      cargarDemo,
      sesionDemo,
      usuarioGoogle,
      sucursalPropia,
      administradora,
      esCuentaAdministradora,
      veCompanias,
      vista,
      verComo,
      iniciarSesion,
      cerrarSesion,
      salio,
      volverAEntrar,
      legajoAbierto,
      abrirLegajo,
      misNotificaciones,
      marcarLeida,
      marcarTodasLeidas,
    ],
  )

  return <AppContext.Provider value={valor}>{children}</AppContext.Provider>
}

export function useApp(): EstadoApp {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp debe usarse dentro de <AppProvider>')
  return ctx
}

/** Comprobantes filtrados por la sucursal elegida en el encabezado. */
/**
 * Pantallas de Gerencia para la sucursal "Sucursal + compañías" (y el legajo de una factura de otra
 * sucursal): adentro se ve todo el grupo como Gerencia, solo para mirar. El servidor igual rechaza
 * cualquier cambio en una factura que no es de su sucursal.
 */
export function SoloParaMirar({ children, activa = true }: { children: ReactNode; activa?: boolean }) {
  const app = useApp()
  const valor = useMemo<EstadoApp>(
    () => ({ ...app, rol: 'gerencia', sucursal: TODAS_LAS_SUCURSALES, setSucursal: () => {} }),
    [app],
  )
  return activa ? <AppContext.Provider value={valor}>{children}</AppContext.Provider> : <>{children}</>
}

export function useComprobantes(): Comprobante[] {
  const { datos, sucursal } = useApp()
  return useMemo(() => {
    if (!datos) return []
    if (sucursal === TODAS_LAS_SUCURSALES) return datos.comprobantes
    return datos.comprobantes.filter((c) => c.sucursal === sucursal)
  }, [datos, sucursal])
}
