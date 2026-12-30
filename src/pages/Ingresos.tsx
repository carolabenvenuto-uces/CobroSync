import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, Clock, Copy, Download, FileText, Landmark, Link2, Loader2, Upload, X } from 'lucide-react'
import { EncabezadoPagina } from '../components/ui/Card'
import { Chip } from '../components/ui/Badges'
import { claseSelect } from '../components/ui/Estados'
import { Tabla, type Columna } from '../components/ui/Tabla'
import { useApp } from '../context/AppContext'
import {
  cuentaIngreso,
  esperadoPara,
  facturasParaIngreso,
  facturasPorNumero,
  leerExtracto,
  NOMBRE_ESTADO_INGRESO,
  pareceCompania,
  reconocer,
  unirHojasBbva,
  saldoFactura,
  sumaRetenciones,
  TIPOS_RETENCION,
  TOLERANCIA_RETENCIONES,
  type TipoRetencion,
  type EstadoIngreso,
  type Ingreso,
  type MovimientoBanco,
} from '../domain/ingresos'
import type { Comprobante } from '../domain/tipos'
import { cuandoTermine, enOrden } from '../lib/enOrden'
import { useConMargen } from '../lib/useConMargen'
import { useMensajeTemporal } from '../lib/useMensajeTemporal'
import { formatoComprobante, formatoFecha, formatoPesos, leerImporte } from '../lib/formato'
import { xlsAFilas } from '../lib/xls'
import { diffDias, sumarDias } from '../lib/fechas'
import { copiarTexto } from '../lib/copiar'
import { descargarExcel } from '../lib/exportar'
import { xlsxAFilas } from '../lib/xlsx'
import { cambiarIngresoEnGoogle, crearPagoEsperadoEnGoogle, fijarInicioIngresosEnGoogle, guardarIngresosEnGoogle, obtenerIngresosConInicioDeGoogle, unirConEsperadoEnGoogle } from '../services/google'

const TONO: Record<EstadoIngreso, 'gris' | 'rojo' | 'amarillo' | 'verde' | 'azul' | 'celeste'> = {
  sin_identificar: 'rojo',
  sin_facturas: 'gris',
  esperando: 'celeste',
  falta_retenciones: 'celeste',
  para_cobrar: 'azul',
  cobrado: 'verde',
  diferencia: 'amarillo',
  descartado: 'gris',
}

/**
 * Ingresos a los bancos (solo Cobranzas): los pagos de las compañías, de los extractos del BBVA y del
 * Galicia. Cada pago se une a las facturas que paga; con las retenciones cargadas, pasan a cobradas.
 */
export default function Ingresos() {
  const { datos, fuente, hoy, actualizarComprobante, reservarFacturas, reservas, consultaRapida, usuario } = useApp()
  const aseguradoras = datos?.aseguradoras ?? []
  const comprobantes = datos?.comprobantes ?? []
  const porId = useMemo(() => new Map(comprobantes.map((c) => [c.id, c])), [comprobantes])
  const nombre = (id: string) => aseguradoras.find((a) => a.id === id)?.nombre ?? ''
  const conGoogle = fuente.tipo === 'google'

  const [ingresos, setIngresos] = useState<Ingreso[] | null>(null)
  const [vista, setVista] = useState('pendientes')
  // Desde qué fecha se usan (lo anterior ya está conciliado en Quiter): null = todavía no se sabe
  const [desde, setDesde] = useState<string | null>(null)
  const [cambiandoDesde, setCambiandoDesde] = useState(false)
  const [fechaDesde, setFechaDesde] = useState('')
  // Los avisos se borran solos (los de "listo" a los 8 segundos; los errores a los 20)
  const [errorAviso, setErrorAviso] = useMensajeTemporal<{ texto: string; error: boolean }>()
  const error = errorAviso?.texto ?? ''
  const setError = (texto: string) => setErrorAviso(texto ? { texto, error: true } : null)
  const [avisoTexto, setAvisoTexto] = useMensajeTemporal<string>()
  const aviso = avisoTexto ?? ''
  const setAviso = (texto: string) => setAvisoTexto(texto || null)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [previa, setPrevia] = useState<Previa | null>(null)
  // Para que se vea que está trabajando: leyendo el archivo, guardando el extracto, la fecha o un cambio
  const [leyendo, setLeyendo] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [cambiosEnCurso, setCambiosEnCurso] = useState(0)
  const [guardadoRecien, setGuardadoRecien] = useState(false)
  const archivo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!conGoogle) {
      setIngresos([])
      return
    }
    obtenerIngresosConInicioDeGoogle()
      .then((r) => {
        setIngresos(r.ingresos)
        setDesde(r.desde)
      })
      .catch((e: Error) => setError(e.message))
  }, [conGoogle])

  const ingresosActuales = ingresos
  async function leerArchivo(f: File | undefined) {
    if (!f) return
    setError('')
    setAviso('')
    setLeyendo(true)
    try {
      // Lo último del servidor (por ejemplo, un pago esperado que cargó otra persona hace un rato)
      let ingresos = ingresosActuales
      try {
        const r = await obtenerIngresosConInicioDeGoogle()
        ingresos = r.ingresos
        setIngresos(r.ingresos)
      } catch {
        /* sigue con lo que hay en pantalla */
      }
      const datosArchivo = await f.arrayBuffer()
      const inicio = new Uint8Array(datosArchivo.slice(0, 2))
      // .xlsx (Galicia) empieza con "PK"; el .xls del BBVA, con la hoja de los últimos 60 días
      const esXlsx = inicio[0] === 0x50 && inicio[1] === 0x4b
      const filas = esXlsx ? await xlsxAFilas(datosArchivo, /hist/i) : xlsAFilas(datosArchivo, /hist/i)
      let { banco, movimientos } = leerExtracto(filas)
      // BBVA: lo de hoy está en otra hoja ("Movimientos del Día")
      if (banco === 'BBVA') {
        try {
          const delDia = leerExtracto(esXlsx ? await xlsxAFilas(datosArchivo, /d[ií]a/i) : xlsAFilas(datosArchivo, /d[ií]a/i))
          if (delDia.banco === 'BBVA') movimientos = unirHojasBbva(movimientos, delDia.movimientos)
        } catch {
          /* sin la hoja del día */
        }
      }
      // Los pagos esperados (retenciones que llegaron antes): el movimiento que coincide se une solo
      const esperados = (ingresos ?? []).filter((i) => i.banco === 'Esperado' && !i.descartado).map((i) => ({ i, netoEsperado: cuentaIngreso(i, porId).netoEsperado }))
      const usados = new Set<string>()
      // Lo que ya está cargado (en cualquier estado, conciliado o no) no se vuelve a mostrar: solo lo nuevo
      const yaCargadas = new Set((ingresos ?? []).map((i) => i.clave))
      const desdeInicio = movimientos.filter((m) => !desde || m.fecha >= desde)
      const repetidas = desdeInicio.filter((m) => yaCargadas.has(m.clave)).length
      const lista = desdeInicio.filter((m) => !yaCargadas.has(m.clave)).map((m) => {
        const aseguradoraId = reconocer(m, aseguradoras)
        const esperado = esperadoPara({ ...m, aseguradoraId }, esperados, usados)
        if (esperado) usados.add(esperado.id)
        // La acreditación en el banco de un eCheq ya cargado: no se carga otra vez
        // (el eCheq se deposita desde su fecha de pago y se acredita después de la compensación: unos días de margen)
        const esEcheq =
          m.banco !== 'eCheq' &&
          (ingresos ?? []).some((i) => {
            const desdePago = i.fechaAcreditacion || i.fecha
            return i.banco === 'eCheq' && !i.descartado && Math.abs(i.importe - m.importe) < 0.01 && m.fecha >= desdePago && diffDias(desdePago, m.fecha) <= 40
          })
        const grupo: Grupo = esEcheq ? 'echeq' : aseguradoraId ? 'compania' : pareceCompania(m.texto, m.concepto) ? 'parece' : 'otro'
        return { ...m, aseguradoraId, grupo, elegido: grupo === 'compania' || grupo === 'parece', unirA: grupo === 'echeq' ? undefined : esperado?.id }
      })
      if (!lista.length && banco !== 'eCheq') {
        setAviso(`${banco}: no hay movimientos desde el ${formatoFecha(desde ?? '')}.`)
        return
      }
      // eCheqs que ya estaban cargados: se mandan igual para corregir sus fechas (y ocultar los recibidos antes)
      const cargadas = new Set((ingresos ?? []).map((i) => i.clave))
      const correcciones = banco === 'eCheq' ? movimientos.filter((m) => cargadas.has(m.clave)) : []
      if (!lista.length && correcciones.length) {
        const r = await guardarIngresosEnGoogle(correcciones.map((m) => ({ ...m, aseguradoraId: '' })))
        setIngresos(r.ingresos)
        setAviso('eCheqs: no hay cheques nuevos desde la fecha de inicio. Se corrigieron las fechas de los que ya estaban cargados.')
        return
      }
      if (!lista.length) {
        setAviso(repetidas ? `${banco}: no hay movimientos nuevos (los ${repetidas} del archivo ya estaban cargados).` : `${banco}: no hay movimientos desde el ${formatoFecha(desde ?? '')}.`)
        return
      }
      setPrevia({ banco, movimientos: lista, correcciones, repetidas })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLeyendo(false)
      if (archivo.current) archivo.current.value = ''
    }
  }

  // Al tocar Guardar hay unos segundos para arrepentirse: recién después se manda a Google
  const margen = useConMargen()
  const enSegundos = margen.faltan
  const pedirGuardar = () => margen.pedir(() => void guardarPrevia())
  const noGuardar = margen.cancelar
  async function guardarPrevia() {
    if (!previa) return
    // Los que se identificaron a mano: la compañía aprende cómo figura en el banco
    const elegidos = previa.movimientos
      .filter((m) => m.elegido)
      .map(({ elegido: _e, grupo, ...m }) => ({ ...m, aprender: grupo !== 'compania' && !!m.aseguradoraId && !!m.texto && !m.cuit, unirA: m.aseguradoraId ? m.unirA : undefined }))
    setGuardando(true)
    try {
      const yaEnLista = new Set(elegidos.map((m) => m.clave))
      const r = await guardarIngresosEnGoogle([...elegidos, ...(previa.correcciones ?? []).filter((m) => !yaEnLista.has(m.clave)).map((m) => ({ ...m, aseguradoraId: '' }))])
      setIngresos(r.ingresos)
      // Los pagos esperados que se completaron: sus facturas ya tienen pago en el banco
      for (const m of elegidos) {
        const ing = m.unirA ? r.ingresos.find((x) => x.id === m.unirA && x.banco !== 'Esperado') : undefined
        if (ing) for (const id of ing.facturas) actualizarComprobante(id, { fechaPago: ing.fecha })
      }
      // Cuáles entraron, para que se vea qué se sumó
      const detalle = (r.nuevosDetalle ?? []).map((n) => `${n.aseguradoraId ? nombre(n.aseguradoraId) : 'Sin identificar'} ${formatoPesos(n.importe)}${n.unido ? ' (con su pago esperado)' : ''}`)
      setAviso(
        `${previa.banco}: ${r.nuevos} ${r.nuevos === 1 ? 'pago nuevo' : 'pagos nuevos'}${r.unidos ? ` · ${r.unidos} ${r.unidos === 1 ? 'pago esperado completado' : 'pagos esperados completados'}` : ''}${r.repetidos ? ` · ${r.repetidos} ya estaban cargados` : ''}${r.anteriores ? ` · ${r.anteriores} anteriores al ${formatoFecha(desde ?? '')}, no se cargan` : ''}.${detalle.length ? ` ${detalle.join(' · ')}.` : ''}`,
      )
      setPrevia(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
    }
  }

  function cambiarLocal(id: string, cambios: Partial<Ingreso>) {
    setIngresos((l) => (l ?? []).map((i) => (i.id === id ? { ...i, ...cambios } : i)))
  }
  async function cambiar(id: string, cambiosPedidos: Parameters<typeof cambiarIngresoEnGoogle>[1]) {
    // Pago esperado: se guarda lo que tiene que ingresar, para que se una solo cuando entra al banco
    const ing = (ingresos ?? []).find((x) => x.id === id)
    let cambios = cambiosPedidos
    if (ing?.banco === 'Esperado' && ('facturas' in cambios || 'retenciones' in cambios)) {
      const ids = cambios.facturas ?? ing.facturas
      const total = ids.reduce((t, f) => {
        const c = porId.get(f)
        return t + (c ? saldoFactura(c) : 0)
      }, 0)
      const ret = 'retenciones' in cambios ? (cambios.retenciones ?? 0) : (ing.retenciones ?? 0)
      cambios = { ...cambios, importe: Math.round((total - ret) * 100) / 100 }
    }
    const { aprender: _a, ...locales } = cambios
    cambiarLocal(id, locales as Partial<Ingreso>)
    setCambiosEnCurso((n) => n + 1)
    setGuardadoRecien(false)
    try {
      await enOrden(() => cambiarIngresoEnGoogle(id, cambios))
      setGuardadoRecien(true)
      setTimeout(() => setGuardadoRecien(false), 2500)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setCambiosEnCurso((n) => n - 1)
    }
  }

  async function nuevoEsperado() {
    setGuardando(true)
    try {
      const nuevo = await crearPagoEsperadoEnGoogle('')
      setIngresos((l) => [...(l ?? []), nuevo])
      setAbierto(nuevo.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
    }
  }
  const [uniendo, setUniendo] = useState<string | null>(null)
  async function unir(ingresoId: string, esperadoId: string) {
    setUniendo(esperadoId)
    setGuardando(true)
    try {
      const r = await unirConEsperadoEnGoogle(ingresoId, esperadoId)
      setIngresos(r.ingresos)
      for (const id of r.unido.facturas) actualizarComprobante(id, { ingresoId: r.unido.id, fechaPago: r.unido.fecha })
      setAbierto(r.unido.id)
      setAviso(`Listo: el pago de ${nombre(r.unido.aseguradoraId)} por ${formatoPesos(r.unido.importe)} quedó unido a su pago esperado.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
      setUniendo(null)
    }
  }

  async function guardarDesde() {
    setGuardando(true)
    try {
      const r = await fijarInicioIngresosEnGoogle(fechaDesde)
      setDesde(r.desde)
      setIngresos(r.ingresos)
      setCambiandoDesde(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
    }
  }

  const lista = ingresos ?? []
  const conCuenta = lista.map((i) => ({ i, ...cuentaIngreso(i, porId) }))
  const visibles = conCuenta.filter((x) => x.estado !== 'descartado')
  const mes = hoy.slice(0, 7)
  // Para el uso diario: los pagos según lo que falta hacer, como solapas que filtran la tabla
  const VISTAS: { clave: string; titulo: string; estados: EstadoIngreso[] | null }[] = [
    { clave: 'pendientes', titulo: 'Pendientes', estados: ['sin_identificar', 'sin_facturas', 'falta_retenciones', 'diferencia', 'para_cobrar', 'esperando'] },
    { clave: 'sin_identificar', titulo: 'Sin identificar', estados: ['sin_identificar'] },
    { clave: 'sin_facturas', titulo: 'Esperando retenciones', estados: ['sin_facturas'] },
    { clave: 'faltan', titulo: 'Faltan retenciones o no cierra', estados: ['falta_retenciones', 'diferencia'] },
    { clave: 'para_cobrar', titulo: 'Listos para conciliar', estados: ['para_cobrar'] },
    { clave: 'esperando', titulo: 'Esperando el ingreso del pago', estados: ['esperando'] },
    { clave: 'conciliados', titulo: 'Conciliados', estados: ['cobrado'] },
    { clave: 'todos', titulo: 'Todos', estados: null },
  ]
  const enVista = (v: (typeof VISTAS)[number]) => (v.estados ? visibles.filter((x) => v.estados!.includes(x.estado)) : visibles)
  const vistaActual = VISTAS.find((v) => v.clave === vista) ?? VISTAS[0]
  const filasVista = enVista(vistaActual)
  const nombreMes = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(mes.slice(5)) - 1]
  const ingresadoMes = visibles
    .filter((x) => x.i.aseguradoraId && x.i.banco !== 'Esperado' && (x.i.fechaAcreditacion || x.i.fecha).startsWith(mes) && (x.i.fechaAcreditacion || x.i.fecha) <= hoy)
    .reduce((t, x) => t + x.i.importe, 0)
  // Los eCheqs recibidos que todavía no llegaron a su fecha de pago (antes no se pueden depositar)
  const echeqsFuturo = visibles.filter((x) => x.i.aseguradoraId && x.i.fechaAcreditacion && x.i.fechaAcreditacion > hoy).reduce((t, x) => t + x.i.importe, 0)

  const columnas: Columna<(typeof conCuenta)[number]>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha',
      orden: (x) => x.i.fecha,
      celda: (x) => (
        <div className="whitespace-nowrap">
          {formatoFecha(x.i.fecha)}
          {x.i.fechaAcreditacion && x.i.fechaAcreditacion !== x.i.fecha && <div className="text-[11px] text-slate-500">fecha de pago {formatoFecha(x.i.fechaAcreditacion)}</div>}
        </div>
      ),
    },
    { clave: 'banco', titulo: 'Banco', filtro: (x) => x.i.banco, celda: (x) => x.i.banco },
    {
      clave: 'compania',
      movil: 'titulo',
      titulo: 'Compañía',
      orden: (x) => nombre(x.i.aseguradoraId),
      filtro: (x) => nombre(x.i.aseguradoraId) || 'Sin identificar',
      celda: (x) => (
        <div>
          <div className="whitespace-nowrap font-semibold">{nombre(x.i.aseguradoraId) || <span className="text-red-800">Sin identificar</span>}</div>
          <div className="text-[11px] text-slate-500">{x.i.texto || x.i.concepto}</div>
        </div>
      ),
    },
    {
      clave: 'importe',
      titulo: 'Importe',
      derecha: true,
      orden: (x) => (x.i.banco === 'Esperado' ? x.netoEsperado : x.i.importe),
      celda: (x) =>
        x.i.banco === 'Esperado' ? (
          <span className="whitespace-nowrap text-slate-500 tabular-nums">esperado {formatoPesos(x.netoEsperado)}</span>
        ) : (
          <span className="whitespace-nowrap tabular-nums">{formatoPesos(x.i.importe)}</span>
        ),
    },
    {
      clave: 'facturas',
      titulo: 'Facturas',
      derecha: true,
      orden: (x) => x.facturas.length,
      celda: (x) => (x.facturas.length ? <span className="whitespace-nowrap tabular-nums">{x.facturas.length} · {formatoPesos(x.total)}</span> : <span className="text-slate-400">—</span>),
    },
    {
      clave: 'retenciones',
      titulo: 'Retenciones',
      derecha: true,
      celda: (x) => (x.facturas.length ? <span className="whitespace-nowrap tabular-nums">{x.sinRetenciones ? `esperadas ${formatoPesos(x.diferencia)}` : formatoPesos(x.i.retenciones ?? 0)}</span> : <span className="text-slate-400">—</span>),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      filtro: (x) => NOMBRE_ESTADO_INGRESO[x.estado],
      celda: (x) => (
        <div>
          <Chip tono={TONO[x.estado]}>{NOMBRE_ESTADO_INGRESO[x.estado]}</Chip>
          {conciliandoOtra(x.i.id) && <div className="mt-0.5 text-[11px] font-semibold text-sky-800">Lo está conciliando {conciliandoOtra(x.i.id)}</div>}
        </div>
      ),
    },
  ]

  const abiertoCon = conCuenta.find((x) => x.i.id === abierto)
  // Quién está conciliando cada pago (la otra persona de Cobranzas), para no pararse en el mismo
  const conciliandoOtra = (id: string) => {
    const r = reservas[id]
    return r && r.por !== usuario && Date.parse(r.hasta) > Date.now() ? r.por : null
  }
  // Con Ingresos abierto se consulta seguido (para ver enseguida quién abrió cada pago)
  useEffect(() => {
    consultaRapida(true)
    return () => consultaRapida(false)
  }, [consultaRapida])
  // El pago abierto queda reservado mientras se lo mira (se renueva; se suelta al cerrarlo)
  useEffect(() => {
    if (!abierto || !conGoogle) return
    const id = abierto
    const tomar = () => void reservarFacturas([id]).catch(() => undefined)
    tomar()
    const renovar = setInterval(tomar, 8 * 60_000)
    return () => {
      clearInterval(renovar)
      void reservarFacturas([], [id]).catch(() => undefined)
    }
  }, [abierto, conGoogle, reservarFacturas])

  return (
    <>
      <EncabezadoPagina
        titulo="Ingresos a los bancos"
        subtitulo="Los pagos de las compañías según los extractos del BBVA y del Galicia, y los eCheqs"
        acciones={
          conGoogle &&
          !!desde && (
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={guardando}
              onClick={() => void nuevoEsperado()}
              title="Las retenciones llegaron antes que el pago: cargá las facturas y las retenciones, y se une cuando entra al banco"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" /> Pago esperado
            </button>
            <label className={`inline-flex items-center gap-1.5 rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white hover:bg-marca-oscuro ${leyendo ? 'pointer-events-none opacity-70' : 'cursor-pointer'}`}>
              {leyendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {leyendo ? 'Leyendo el archivo…' : 'Subir extracto o eCheqs'}
              <input ref={archivo} type="file" accept=".xls,.xlsx" className="sr-only" onChange={(e) => void leerArchivo(e.target.files?.[0])} />
            </label>
            </div>
          )
        }
      />
      {!conGoogle && <p className="mb-4 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">Los ingresos funcionan en la versión conectada a la cuenta de la empresa.</p>}
      {conGoogle && desde !== null && (cambiandoDesde || !desde) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700">
          <CalendarDays className="h-4 w-4 text-slate-500" />
          <span className="font-semibold">{desde ? 'Usar los pagos desde el' : '¿Desde qué fecha empezás a usar los ingresos? Lo anterior no se carga (ya está conciliado en Quiter).'}</span>
          <input type="date" value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} max={hoy} className={`${claseSelect} py-1`} />
          <button type="button" disabled={!fechaDesde || guardando} onClick={() => void guardarDesde()} className="rounded-lg bg-marca px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          {desde && (
            <button type="button" onClick={() => setCambiandoDesde(false)} className="text-xs font-semibold text-slate-600 hover:underline">
              Cancelar
            </button>
          )}
        </div>
      )}
      {error && <p className="mb-4 rounded-lg border border-sem-rojo/30 bg-sem-rojo/5 px-4 py-3 text-sm text-red-900">{error}</p>}
      {aviso && <p className="mb-4 rounded-lg border border-esmeralda/30 bg-esmeralda/5 px-4 py-3 text-sm text-teal-900">{aviso}</p>}

      {/* Lo que falta hacer: cada solapa filtra la tabla. A la derecha, los totales y desde cuándo se usan */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {VISTAS.map((v) => {
            const n = enVista(v).length
            const activa = v.clave === vistaActual.clave
            const urgente = !activa && n > 0 && (v.clave === 'sin_identificar' || v.clave === 'faltan' || v.clave === 'para_cobrar')
            return (
              <button
                key={v.clave}
                type="button"
                onClick={() => setVista(v.clave)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  activa ? 'bg-marca text-white' : urgente ? (v.clave === 'para_cobrar' ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200' : v.clave === 'sin_identificar' ? 'bg-red-50 text-red-800 ring-1 ring-red-200' : 'bg-orange-50 text-orange-800 ring-1 ring-orange-200') : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {v.titulo} <span className={activa ? 'text-white/80' : 'text-slate-500'}>{n}</span>
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span>
            Ingresado en {nombreMes}: <strong className="tabular-nums text-noche">{formatoPesos(ingresadoMes)}</strong>
          </span>
          {echeqsFuturo > 0 && (
            <span>
              eCheqs con pago a futuro: <strong className="tabular-nums text-noche">{formatoPesos(echeqsFuturo)}</strong>
            </span>
          )}
          {conGoogle && desde && !cambiandoDesde && (
            <button
              type="button"
              onClick={() => {
                setFechaDesde(desde)
                setCambiandoDesde(true)
              }}
              title="Desde qué fecha se cargan los pagos (lo anterior ya está conciliado en Quiter). Tocá para cambiarla."
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-marca"
            >
              <CalendarDays className="h-3.5 w-3.5" /> Desde {formatoFecha(desde)}
            </button>
          )}
        </div>
      </div>

      {ingresos === null && !error ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-marca" /> Cargando los ingresos…
        </div>
      ) : (
        <Tabla
          id="ingresos"
          filas={filasVista}
          columnas={columnas}
          clave={(x) => x.i.id}
          onFila={(x) => setAbierto(x.i.id)}
          buscar={(x) => [nombre(x.i.aseguradoraId), x.i.texto, x.i.concepto, x.i.referencia, x.i.cuit].join(' ')}
          textoBusqueda="Buscar por compañía, texto del banco o referencia"
          ordenInicial={{ clave: 'fecha', dir: 'desc' }}
          vacio={visibles.length ? `No hay pagos en "${vistaActual.titulo}".` : 'Todavía no hay ingresos. Subí el extracto del BBVA o del Galicia, o los eCheqs aceptados, tal como los baja el banco.'}
          resumen={(l) => (
            <>
              <strong>{l.length}</strong> pagos · {formatoPesos(l.reduce((t, x) => t + x.i.importe, 0))}
            </>
          )}
        />
      )}

      {previa && <VistaPrevia previa={previa} nombre={nombre} aseguradoras={aseguradoras} onCambiar={setPrevia} guardando={guardando} enSegundos={enSegundos} onGuardar={pedirGuardar} onNoGuardar={noGuardar} onCerrar={() => !guardando && enSegundos === null && setPrevia(null)} />}
      {abiertoCon && <FichaIngreso
          conciliandoOtra={conciliandoOtra(abiertoCon.i.id)}
          // Con otra clave por pago: al pasar de un pago a otro (por ejemplo, al unir) se arma de cero
          key={abiertoCon.i.id}
          x={abiertoCon}
          esperados={conCuenta.filter((y) => y.i.banco === 'Esperado' && !y.i.descartado && y.i.aseguradoraId === abiertoCon.i.aseguradoraId && y.i.id !== abiertoCon.i.id)}
          onUnir={(esperadoId) => void unir(abiertoCon.i.id, esperadoId)}
          uniendo={uniendo}
          comprobantes={comprobantes}
          estadoGuardado={cambiosEnCurso > 0 ? 'guardando' : guardadoRecien ? 'guardado' : null} onCambiar={(c) => void cambiar(abiertoCon.i.id, c)} onCerrar={() => setAbierto(null)}
          onListo={() => {
            setAbierto(null)
            setAviso(`Listo: quedaron guardados los cambios del pago${abiertoCon.i.aseguradoraId ? ` de ${nombre(abiertoCon.i.aseguradoraId)}` : ''}.`)
          }}
        />}
    </>
  )
}

type Grupo = 'compania' | 'parece' | 'echeq' | 'otro'
type Previa = {
  banco: string
  movimientos: (MovimientoBanco & { elegido: boolean; grupo: Grupo; unirA?: string })[]
  /** eCheqs ya cargados (con la fecha vieja) que se corrigen sin mostrarse */
  correcciones?: Omit<MovimientoBanco, 'aseguradoraId'>[]
  /** cuántos del archivo ya estaban cargados (no se muestran) */
  repetidas?: number
}

/** Lo que se leyó del extracto, antes de guardarlo: los de compañías van elegidos; el resto, a elección. */
function VistaPrevia({
  previa,
  nombre,
  aseguradoras,
  onCambiar,
  guardando,
  enSegundos,
  onGuardar,
  onNoGuardar,
  onCerrar,
}: {
  previa: Previa
  nombre: (id: string) => string
  aseguradoras: { id: string; nombre: string; pausada?: boolean }[]
  onCambiar: (p: Previa) => void
  guardando: boolean
  /** cuenta regresiva antes de guardar (null = no se tocó Guardar) */
  enSegundos: number | null
  onGuardar: () => void
  onNoGuardar: () => void
  onCerrar: () => void
}) {
  const [verOtros, setVerOtros] = useState(false)
  const grupos = [
    { clave: 'compania', titulo: 'De compañías (reconocidas)' },
    { clave: 'parece', titulo: 'Parecen de compañías, sin identificar' },
    { clave: 'echeq', titulo: 'Depósito de eCheqs ya cargados (no se vuelven a cargar)' },
    { clave: 'otro', titulo: 'Otros créditos (clientes, tarjetas, cuentas propias…)' },
  ] as const
  const cambiarMov = (clave: string, c: Partial<Previa['movimientos'][number]>) =>
    onCambiar({ ...previa, movimientos: previa.movimientos.map((m) => (m.clave === clave ? { ...m, ...c } : m)) })
  const elegidos = previa.movimientos.filter((m) => m.elegido)
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-noche/30 p-2 sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-noche">{previa.banco === 'eCheq' ? 'eCheqs aceptados' : `Extracto ${previa.banco}`}</h2>
            <p className="text-xs text-slate-500">
              {previa.movimientos.length} {previa.movimientos.length === 1 ? 'movimiento nuevo' : 'movimientos nuevos'}
              {previa.repetidas ? ` · ${previa.repetidas} ya estaban cargados y no se muestran` : ''}. Se guardan los elegidos.
            </p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
            <X className="h-5 w-5" />
          </button>
        </div>
        {grupos.map((g) => {
          const l = previa.movimientos.filter((m) => m.grupo === g.clave)
          if (!l.length) return null
          const oculto = (g.clave === 'otro' || g.clave === 'echeq') && !verOtros
          return (
            <section key={g.clave} className="mt-4 rounded-xl border border-slate-200 p-3">
              <h3 className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-500">
                <span>
                  {g.titulo} · {l.length}
                </span>
                {(g.clave === 'otro' || g.clave === 'echeq') && (
                  <button type="button" onClick={() => setVerOtros(!verOtros)} className="font-semibold normal-case text-marca hover:underline">
                    {verOtros ? 'Ocultar' : 'Ver'}
                  </button>
                )}
              </h3>
              {!oculto && (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {l.map((m) => (
                    <li key={m.clave} className="flex flex-wrap items-center gap-2 py-1.5">
                      <input type="checkbox" checked={m.elegido} onChange={(e) => cambiarMov(m.clave, { elegido: e.target.checked })} aria-label="Guardar" />
                      <span className="w-16 tabular-nums text-slate-500">{formatoFecha(m.fecha)}</span>
                      <span className="w-32 text-right font-semibold tabular-nums">{formatoPesos(m.importe)}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-slate-600" title={`${m.texto} ${m.concepto}`}>
                        {m.texto || m.concepto}
                      </span>
                      {m.unirA && (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-900" title="Coincide con un pago esperado: se completa con este movimiento">
                          <Link2 className="h-3 w-3" /> Pago esperado
                        </span>
                      )}
                      {g.clave === 'compania' ? (
                        <span className="text-xs font-semibold text-violet-800">{nombre(m.aseguradoraId)}</span>
                      ) : (
                        <select
                          value={m.aseguradoraId}
                          onChange={(e) => cambiarMov(m.clave, { aseguradoraId: e.target.value, elegido: true })}
                          className={`${claseSelect} py-1 text-xs`}
                          aria-label="Compañía"
                        >
                          <option value="">Sin identificar</option>
                          {[...aseguradoras]
                            .filter((a) => !a.pausada)
                            .sort((a, b) => a.nombre.localeCompare(b.nombre))
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.nombre}
                              </option>
                            ))}
                        </select>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
        <div className="mt-4 flex items-center justify-end gap-2">
          <span className="mr-auto text-sm text-slate-600">
            <strong>{elegidos.length}</strong> elegidos · {formatoPesos(elegidos.reduce((t, m) => t + m.importe, 0))}
          </span>
          {enSegundos !== null ? (
            <button type="button" onClick={onNoGuardar} className="rounded-lg border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">
              Cancelar
            </button>
          ) : (
            <button
              type="button"
              disabled={guardando}
              onClick={onCerrar}
              title={guardando ? 'Ya se está guardando: no se puede cancelar' : undefined}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
          )}
          <button type="button" disabled={!elegidos.length || guardando || enSegundos !== null} onClick={onGuardar} className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-60">
            {(guardando || enSegundos !== null) && <Loader2 className="h-4 w-4 animate-spin" />}
            {guardando ? 'Guardando…' : enSegundos !== null ? `Se guarda en ${enSegundos}…` : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Un pago: su compañía, las facturas que paga (de la orden de pago), las retenciones y el cobro. */
function FichaIngreso({
  conciliandoOtra,
  x,
  esperados,
  onUnir,
  uniendo,
  comprobantes,
  estadoGuardado,
  onCambiar,
  onCerrar,
  onListo,
}: {
  /** si la otra persona de Cobranzas tiene abierto este pago */
  conciliandoOtra: string | null
  x: { i: Ingreso } & ReturnType<typeof cuentaIngreso>
  /** pagos esperados de la misma compañía (para unirlos con este pago del banco) */
  esperados: ({ i: Ingreso } & ReturnType<typeof cuentaIngreso>)[]
  onUnir: (esperadoId: string) => void
  /** el pago esperado que se está uniendo (mientras el servidor trabaja) */
  uniendo: string | null
  comprobantes: Comprobante[]
  estadoGuardado: 'guardando' | 'guardado' | null
  onCambiar: (c: Parameters<typeof cambiarIngresoEnGoogle>[1]) => void
  onCerrar: () => void
  onListo: () => void
}) {
  const { datos, hoy, actualizarComprobante, registrarEvento, abrirLegajo } = useApp()
  const [terminando, setTerminando] = useState(false)
  // "Guardar y cerrar": espera a que se guarde lo último (un campo que se acaba de dejar) y confirma
  async function listo() {
    setTerminando(true)
    await new Promise((r) => setTimeout(r, 0))
    await cuandoTermine()
    setTerminando(false)
    onListo()
  }
  const { i } = x
  const esperado = i.banco === 'Esperado'
  const aseguradoras = datos?.aseguradoras ?? []
  const nombreCompania = (id: string) => aseguradoras.find((a) => a.id === id)?.nombre ?? id
  const [numeros, setNumeros] = useState('')
  const [noEncontradas, setNoEncontradas] = useState<string[]>([])
  const [buscar, setBuscar] = useState('')
  // Como en la planilla: filtrar por al día / vencida, marcar las que entraron y tener sus referencias
  // Con facturas ya marcadas (por ejemplo, un pago esperado) se empieza por las marcadas
  const [ver, setVer] = useState<'todas' | 'vencidas' | 'al_dia' | 'sin_presentar' | 'cobradas' | 'nc' | 'marcadas'>(i.facturas.length ? 'marcadas' : 'todas')
  // Un pago conciliado solo muestra las facturas que entraron en él
  const soloLectura = x.estado === 'cobrado'
  const [copiadas, setCopiadas] = useState(false)
  // La fila donde se está parado en la lista (se mueve con las flechas)
  const [filaActual, setFilaActual] = useState(-1)
  // Si el navegador no deja copiar: se muestran para copiarlas a mano (Ctrl+C)
  const [verReferencias, setVerReferencias] = useState<string | null>(null)
  // Cada retención con su certificado; si había solo un total (de antes), queda en "Otras"
  // Los importes se escriben con punto para los decimales (1256558.65), sin separador de miles
  const aTexto = (n: number | undefined | null) => (typeof n === 'number' && Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '')
  const [retTextos, setRetTextos] = useState<Record<TipoRetencion, string>>(() => {
    const d = i.retencionesDetalle ?? (typeof i.retenciones === 'number' ? { otras: i.retenciones } : {})
    return Object.fromEntries(TIPOS_RETENCION.map(([k]) => [k, aTexto(d[k])])) as Record<TipoRetencion, string>
  })
  // También las cobradas a mano en el último mes sin pago asociado, para cruzarlas con su pago
  const candidatas = useMemo(() => facturasParaIngreso(i, comprobantes, sumarDias(hoy, -30)).sort((a, b) => a.fecha.localeCompare(b.fecha)), [i, comprobantes, hoy])
  const elegidas = new Set(i.facturas)
  const situacion = (c: Comprobante): 'vencidas' | 'al_dia' | 'sin_presentar' | 'cobradas' | 'nc' => (c.tipo === 'NC' ? 'nc' : c.estado === 'cobrada' ? 'cobradas' : !c.fechaPresentacion || !c.vencimiento ? 'sin_presentar' : c.vencimiento < hoy ? 'vencidas' : 'al_dia')
  const cuantas = (v: typeof ver) => (v === 'todas' ? candidatas.length : v === 'marcadas' ? candidatas.filter((c) => elegidas.has(c.id)).length : candidatas.filter((c) => situacion(c) === v).length)
  // Busca por número aunque se escriba con ceros adelante (0021-00017059) o con el tipo (FC E 21-17059)
  const coincide = (c: Comprobante) => {
    const b = buscar.trim().toLowerCase()
    if (!b) return true
    const num = b.match(/(\d+)\s*-\s*(\d+)/)
    if (num && Number(num[1]) === Number(c.puntoVenta) && Number(num[2]) === Number(c.numero)) return true
    const soloDigitos = b.replace(/\D/g, '')
    if (/^\d+$/.test(b) && (String(Number(c.numero)) === String(Number(soloDigitos)) || String(c.ref ?? '').replace(/\D/g, '') === soloDigitos)) return true
    return `${formatoComprobante(c)} ${c.puntoVenta}-${c.numero} ${c.siniestro} ${c.patente} ${c.ref}`.toLowerCase().includes(b)
  }
  const vistas = candidatas.filter((c) => ver === 'todas' || (ver === 'marcadas' ? elegidas.has(c.id) : situacion(c) === ver)).filter(coincide)
  // Si se busca una y no está entre las que se pueden marcar: se dice por qué
  const porQueNo = buscar.trim() && !vistas.length
    ? comprobantes
        .filter((c) => (c.tipo === 'FC' || c.tipo === 'NC') && coincide(c) && !candidatas.some((x) => x.id === c.id))
        .slice(0, 5)
        .map((c) => {
          const otroPago = c.ingresoId && c.ingresoId !== i.id
          const motivo =
            c.estado === 'anulada'
              ? 'está anulada'
              : otroPago
                ? 'ya está en otro pago'
                : c.aseguradoraId !== i.aseguradoraId && c.presentarEn !== i.aseguradoraId
                  ? `es de ${aseguradoras.find((a) => a.id === c.aseguradoraId)?.nombre ?? c.aseguradoraId}, no de esta compañía`
                  : c.estado === 'cobrada'
                    ? `ya figura cobrada${c.fechaCobro ? ` el ${formatoFecha(c.fechaCobro)}` : ''} (más de un mes atrás)`
                    : 'no se puede marcar en este pago'
          return { c, motivo }
        })
    : []
  const marcadas = candidatas.filter((c) => elegidas.has(c.id))
  // Las referencias de las marcadas, una por renglón: para conciliar el pago en Quiter
  function copiarReferencias() {
    const texto = marcadas.map((c) => c.ref || formatoComprobante(c)).join('\n')
    void copiarTexto(texto).then((ok) => {
      if (ok) {
        setCopiadas(true)
        setTimeout(() => setCopiadas(false), 2000)
      } else setVerReferencias(texto)
    })
  }
  function excelDelPago() {
    descargarExcel(
      `Pago ${nombreCompania(i.aseguradoraId)} ${i.fecha}`,
      ['Ref.', 'Factura', 'Fecha', 'Siniestro', 'Patente', 'Vencimiento', 'Saldo'],
      marcadas.map((c) => [c.ref, formatoComprobante(c), formatoFecha(c.fecha), c.siniestro, c.patente, c.vencimiento ? formatoFecha(c.vencimiento) : '', saldoFactura(c)]),
      `Pago de ${nombreCompania(i.aseguradoraId)} del ${formatoFecha(i.fecha)} por ${formatoPesos(i.importe)} (${i.banco})`,
    )
  }

  function ponerFacturas(ids: string[]) {
    const antes = new Set(i.facturas)
    const ahora = new Set(ids)
    // Un pago esperado todavía no entró al banco: las facturas quedan asociadas, sin fecha de pago
    for (const id of ahora) if (!antes.has(id)) actualizarComprobante(id, { ingresoId: i.id, fechaPago: esperado ? null : i.fecha })
    for (const id of antes) if (!ahora.has(id)) actualizarComprobante(id, { ingresoId: null, fechaPago: null })
    onCambiar({ facturas: ids })
  }
  function marcarNumeros() {
    const r = facturasPorNumero(numeros, candidatas)
    setNoEncontradas(r.noEncontradas)
    ponerFacturas([...new Set([...i.facturas, ...r.ids])])
    setNumeros('')
    // Para ver enseguida las que quedaron marcadas
    setVer('marcadas')
    setBuscar('')
  }
  const leerNumero = (t: string) => (t.trim() ? leerImporte(t) : null)
  const detalleActual = (): Partial<Record<TipoRetencion, number>> =>
    Object.fromEntries(
      TIPOS_RETENCION.map(([k]) => [k, leerNumero(retTextos[k])]).filter((e): e is [TipoRetencion, number] => typeof e[1] === 'number' && Number.isFinite(e[1])),
    )
  const totalRetenciones = sumaRetenciones(detalleActual())
  function guardarRetenciones() {
    if (TIPOS_RETENCION.some(([k]) => { const n = leerNumero(retTextos[k]); return n !== null && !Number.isFinite(n) })) return
    const detalle = detalleActual()
    const total = sumaRetenciones(detalle)
    const antes = JSON.stringify(i.retencionesDetalle ?? null)
    const ahora = JSON.stringify(Object.keys(detalle).length ? detalle : null)
    if (ahora === antes && total === (i.retenciones ?? null)) return
    onCambiar({ retencionesDetalle: Object.keys(detalle).length ? detalle : null, retenciones: total })
  }
  // Arrepentimiento: las facturas que pasó a cobradas este pago (con su fecha) vuelven a como estaban
  const [deshaciendo, setDeshaciendo] = useState(false)
  const cobradasAca = x.facturas.filter((c) => c.estado === 'cobrada' && c.fechaCobro === i.fecha)
  function deshacerConciliacion() {
    for (const c of cobradasAca) {
      actualizarComprobante(c.id, { estado: c.fechaPresentacion ? 'presentada' : 'en_gestion', fechaCobro: null, importeCobrado: null, fechaAcreditacion: null })
      registrarEvento(c.id, 'mensaje', `Se deshizo la conciliación del pago del ${formatoFecha(i.fecha)} (${i.banco} por ${formatoPesos(i.importe)}): la factura ya no figura cobrada`)
    }
    onCambiar({ conciliadoEl: null })
    setDeshaciendo(false)
  }
  function cobrar() {
    for (const c of x.facturas) {
      // Una nota de crédito del pago no se cobra: queda anotado que la compañía la descontó
      if (c.tipo === 'NC') {
        registrarEvento(c.id, 'nota_credito', `Descontada por la compañía en el pago del ${formatoFecha(i.fecha)} (${i.banco} por ${formatoPesos(i.importe)})`)
        continue
      }
      if (c.estado === 'cobrada') continue
      const acredita = i.fechaAcreditacion && i.fechaAcreditacion !== i.fecha ? i.fechaAcreditacion : null
      actualizarComprobante(c.id, { estado: 'cobrada', fechaCobro: i.fecha, importeCobrado: null, fechaAcreditacion: acredita })
      registrarEvento(
        c.id,
        'mensaje',
        `Cobro registrado el ${formatoFecha(i.fecha)}: ${i.banco === 'eCheq' ? 'eCheq' : `pago del ${i.banco}`} por ${formatoPesos(i.importe)}, con las retenciones recibidas${acredita ? `. Fecha de pago del cheque: ${formatoFecha(acredita)}` : ''}`,
      )
    }
    // Queda marcado que este pago se concilió (recién ahí pasa a Conciliados)
    onCambiar({ conciliadoEl: hoy })
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-noche/30 p-2 sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[94vh] w-full max-w-[min(96rem,96vw)] overflow-y-auto overflow-x-hidden rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {conciliandoOtra && (
          <div className="mb-3 rounded-xl border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900">
            {conciliandoOtra} tiene abierto este pago. Para no conciliarlo las dos, coordiná con ella antes de hacer cambios.
          </div>
        )}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-noche">
              {esperado ? (
                <>
                  <Clock className="h-5 w-5 text-sky-700" /> Pago esperado{i.aseguradoraId ? ` · ${nombreCompania(i.aseguradoraId)}` : ''} · cargado el {formatoFecha(i.fecha)}
                </>
              ) : (
                <>
                  <Landmark className="h-5 w-5 text-marca" /> {formatoPesos(i.importe)} · {i.banco} · {formatoFecha(i.fecha)}
                </>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {[i.texto, i.cuit && `CUIT ${i.cuit}`, i.concepto].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {estadoGuardado === 'guardando' && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Guardando…
              </span>
            )}
            {estadoGuardado === 'guardado' && (
              <span className="inline-flex items-center gap-1 text-xs text-teal-700">
                <Check className="h-3.5 w-3.5" /> Guardado
              </span>
            )}
            <Chip tono={TONO[x.estado]}>{NOMBRE_ESTADO_INGRESO[x.estado]}</Chip>
            <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <section className="min-w-0 space-y-3 rounded-xl border border-slate-200 p-4">
            <label className="block text-xs font-semibold text-slate-600">
              Compañía
              <select
                value={i.aseguradoraId}
                onChange={(e) => onCambiar({ aseguradoraId: e.target.value, aprender: !!i.texto && !i.cuit })}
                className={`${claseSelect} mt-1 block w-full`}
              >
                <option value="">Sin identificar</option>
                {[...aseguradoras]
                  .filter((a) => !a.pausada)
                  .sort((a, b) => a.nombre.localeCompare(b.nombre))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
              </select>
              {i.texto && !i.cuit && <span className="mt-1 block font-normal text-slate-500">Se recuerda que "{i.texto}" es esta compañía, para los próximos extractos.</span>}
            </label>

            {!esperado && esperados.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
                <p className="font-semibold">Hay {esperados.length === 1 ? 'un pago esperado' : `${esperados.length} pagos esperados`} de esta compañía. Si es este, unilo y toma sus facturas y retenciones.</p>
                {esperados.map((e) => (
                  <div key={e.i.id} className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">
                      Cargado el {formatoFecha(e.i.fecha)} · {e.facturas.length} {e.facturas.length === 1 ? 'factura' : 'facturas'} · tiene que ingresar {formatoPesos(e.netoEsperado)}
                      {Math.abs(e.netoEsperado - i.importe) <= TOLERANCIA_RETENCIONES ? ' · coincide con este pago' : ''}
                    </span>
                    <button
                      type="button"
                      disabled={!!uniendo}
                      onClick={() => onUnir(e.i.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1 font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                    >
                      {uniendo === e.i.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />} {uniendo === e.i.id ? 'Uniendo…' : 'Unir'}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {i.aseguradoraId && (
              <>
                <div className="text-xs font-semibold text-slate-600">
                  {soloLectura ? `Facturas que entraron en el pago (${i.facturas.length})` : 'Facturas que paga'}
                  {!soloLectura && (
                  <div className="mt-1 flex gap-2">
                    <input
                      value={numeros}
                      onChange={(e) => setNumeros(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && marcarNumeros()}
                      placeholder="Pegá los números de la orden de pago (21-20893, 21-20901…)"
                      className={`${claseSelect} min-w-0 flex-1 font-normal`}
                    />
                    <button type="button" disabled={!numeros.trim()} onClick={marcarNumeros} className="rounded-lg border border-marca/40 px-3 text-sm font-semibold text-marca hover:bg-marca/5 disabled:opacity-40">
                      Marcar
                    </button>
                  </div>
                  )}
                  {noEncontradas.length > 0 && <p className="mt-1 font-normal text-orange-800">No están entre las facturas sin cobrar de esta compañía: {noEncontradas.join(', ')}.</p>}
                </div>
                {!soloLectura && (
                <>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['todas', 'Todas'],
                      ['vencidas', 'Vencidas'],
                      ['al_dia', 'Al día'],
                      ['sin_presentar', 'Sin presentar'],
                      ['cobradas', 'Ya cobradas'],
                      ['nc', 'Notas de crédito'],
                      ['marcadas', 'Marcadas'],
                    ] as const
                  ).map(([v, t]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setVer(v)
                        setFilaActual(-1)
                        // Al cambiar de solapa se borra la búsqueda (si no, hay que borrarla a mano)
                        setBuscar('')
                      }}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${ver === v ? 'bg-marca text-white' : 'bg-fondo text-slate-700 hover:bg-slate-200'}`}
                    >
                      {t} ({cuantas(v)})
                    </button>
                  ))}
                </div>
                <input value={buscar} onChange={(e) => { setBuscar(e.target.value); setFilaActual(-1) }} placeholder="Buscar por número, ref., siniestro o patente" className={`${claseSelect} w-full`} />
                {vistas.length > 0 && (
                  <div className="flex flex-wrap gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        ponerFacturas([...new Set([...i.facturas, ...vistas.map((c) => c.id)])])
                        setVer('marcadas')
                        setBuscar('')
                      }}
                      className="text-marca hover:underline"
                    >
                      Marcar las {vistas.length} que se ven
                    </button>
                    <button type="button" onClick={() => ponerFacturas(i.facturas.filter((id) => !vistas.some((c) => c.id === id)))} className="text-slate-600 hover:underline">
                      Desmarcar las que se ven
                    </button>
                  </div>
                )}
                </>
                )}
                <ul
                  tabIndex={0}
                  aria-label="Facturas del pago (con las flechas se sube y se baja; con la barra espaciadora se marca)"
                  onKeyDown={(e) => {
                    // Para ir de a una con el teclado (por ejemplo, al pasar las retenciones a papel)
                    const lista = soloLectura ? marcadas : vistas
                    if (!lista.length) return
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault()
                      const n = Math.min(lista.length - 1, Math.max(0, (filaActual < 0 ? -1 : filaActual) + (e.key === 'ArrowDown' ? 1 : -1)))
                      setFilaActual(n)
                      document.getElementById(`fila-pago-${lista[n].id}`)?.scrollIntoView({ block: 'nearest' })
                    } else if ((e.key === ' ' || e.key === 'Enter') && !soloLectura && filaActual >= 0 && lista[filaActual] && (e.target as HTMLElement).tagName === 'UL') {
                      e.preventDefault()
                      const c = lista[filaActual]
                      ponerFacturas(elegidas.has(c.id) ? i.facturas.filter((y) => y !== c.id) : [...i.facturas, c.id])
                    }
                  }}
                  className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-marca/30"
                >
                  {(soloLectura ? marcadas : vistas).map((c, n) => (
                    <li
                      key={c.id}
                      id={`fila-pago-${c.id}`}
                      // Un clic en la fila solo la elige (para moverse con las flechas): se tilda con el recuadro
                      onMouseDown={(e) => {
                        setFilaActual(n)
                        if ((e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'BUTTON') {
                          e.preventDefault()
                          ;(e.currentTarget.closest('ul') as HTMLElement | null)?.focus()
                        }
                      }}
                    >
                      <div className={`flex items-center gap-2 border-l-4 px-3 py-1.5 ${n === filaActual ? 'border-marca bg-marca/10' : 'border-transparent hover:bg-fondo'}`}>
                        <input
                          type="checkbox"
                          disabled={soloLectura}
                          checked={elegidas.has(c.id)}
                          aria-label={`Marcar ${formatoComprobante(c)}`}
                          className="cursor-pointer"
                          onChange={(e) => ponerFacturas(e.target.checked ? [...i.facturas, c.id] : i.facturas.filter((y) => y !== c.id))}
                        />
                        <span className="w-28 whitespace-nowrap font-semibold">{formatoComprobante(c)}</span>
                        <span className="w-16 whitespace-nowrap text-xs text-slate-600">{c.ref}</span>
                        <span className="w-16 text-xs text-slate-500">{formatoFecha(c.fecha)}</span>
                        <span className={`w-28 shrink-0 truncate whitespace-nowrap text-[11px] font-semibold ${situacion(c) === 'nc' ? 'text-violet-700' : situacion(c) === 'vencidas' ? 'text-red-700' : situacion(c) === 'al_dia' ? 'text-teal-700' : 'text-slate-400'}`}>
                          {situacion(c) === 'nc' ? 'Nota de crédito' : situacion(c) === 'cobradas' ? `Cobrada ${c.fechaCobro ? formatoFecha(c.fechaCobro) : ''}` : situacion(c) === 'vencidas' ? 'Vencida' : situacion(c) === 'al_dia' ? 'Al día' : 'Sin presentar'}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{[c.siniestro, c.patente].filter(Boolean).join(' · ')}</span>
                        <span className="whitespace-nowrap text-right tabular-nums">
                          {formatoPesos(saldoFactura(c))}
                          {c.tipo === 'FC' && (c.acreditado ?? 0) > 0 && <span className="block text-[10px] text-violet-700" title="La NC no cambia el importe de la factura: si la compañía la descontó, marcá la NC en el pago">tiene NC por {formatoPesos(c.acreditado ?? 0)}</span>}
                        </span>
                        <button type="button" onClick={() => abrirLegajo(c.id)} title="Abrir el legajo" aria-label={`Abrir el legajo de ${formatoComprobante(c)}`} className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-marca">
                          <FileText className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                  {!soloLectura && !vistas.length && (
                    <li className="space-y-1 px-3 py-2 text-xs text-slate-500">
                      <p>{buscar.trim() ? (ver !== 'todas' ? 'No está en esta solapa. Probá en "Todas".' : 'No aparece entre las que se pueden marcar en este pago.') : candidatas.length ? 'Ninguna con ese filtro.' : 'No hay facturas sin cobrar de esta compañía.'}</p>
                      {porQueNo.map(({ c, motivo }) => (
                        <p key={c.id} className="text-slate-700">
                          <button type="button" onClick={() => abrirLegajo(c.id)} className="font-semibold text-marca hover:underline">
                            {formatoComprobante(c)}
                          </button>{' '}
                          {motivo}.
                        </p>
                      ))}
                      {buscar.trim() && ver === 'todas' && !porQueNo.length && <p>Tampoco está cargada en CobroSync: puede faltar en la exportación de Quiter o ser anterior a la fecha de inicio.</p>}
                    </li>
                  )}
                </ul>
                {marcadas.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-fondo px-3 py-2 text-xs">
                    <span className="mr-auto font-semibold text-slate-700">
                      {marcadas.length} marcadas · {formatoPesos(x.total)}
                    </span>
                    <button type="button" onClick={copiarReferencias} className="inline-flex items-center gap-1 rounded-lg border border-marca/40 bg-white px-2.5 py-1 font-semibold text-marca hover:bg-marca/5">
                      {copiadas ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copiadas ? 'Copiadas' : 'Copiar las referencias'}
                    </button>
                    <button type="button" onClick={excelDelPago} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50">
                      <Download className="h-3.5 w-3.5" /> Excel
                    </button>
                  </div>
                )}
                {verReferencias !== null && (
                  <div className="space-y-1 rounded-lg border border-orange-200 bg-orange-50 p-2 text-xs text-orange-900">
                    <p>El navegador no dejó copiar. Están seleccionadas: apretá Ctrl+C.</p>
                    <textarea
                      readOnly
                      value={verReferencias}
                      rows={Math.min(8, verReferencias.split('\n').length)}
                      ref={(el) => el?.select()}
                      onBlur={() => setVerReferencias(null)}
                      className="w-full rounded border border-orange-200 bg-white p-1.5 font-mono text-xs"
                    />
                  </div>
                )}
              </>
            )}
          </section>

          <section className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Cuenta</h3>
            <div className="flex justify-between">
              <span className="text-slate-600">{x.facturas.some((c) => c.tipo === 'NC') ? `Facturas y NC (${x.facturas.length})` : `Facturas (${x.facturas.length})`}</span>
              <span className="tabular-nums">{formatoPesos(x.total)}</span>
            </div>
            {!esperado && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-600">Ingresó al banco</span>
                  <span className="tabular-nums">{formatoPesos(i.importe)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                  <span>Diferencia</span>
                  <span className="tabular-nums">{formatoPesos(x.diferencia)}</span>
                </div>
                <p className="text-[11px] text-slate-500">Lo que descontó la compañía: retenciones y percepciones.</p>
              </>
            )}
            <div className="pt-2 text-xs font-semibold text-slate-600">Retenciones recibidas</div>
            {TIPOS_RETENCION.map(([k, t]) => (
              <label key={k} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span>{t}</span>
                <input
                  value={retTextos[k]}
                  onChange={(e) => setRetTextos({ ...retTextos, [k]: e.target.value })}
                  onBlur={guardarRetenciones}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  inputMode="decimal"
                  aria-label={`Retención de ${t}`}
                  className={`${claseSelect} w-36 py-1 text-right tabular-nums`}
                />
              </label>
            ))}
            <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
              <span>Total retenciones</span>
              <span className="tabular-nums">{totalRetenciones === null ? '—' : formatoPesos(totalRetenciones)}</span>
            </div>
            {esperado && (
              <>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                  <span>Tiene que ingresar al banco</span>
                  <span className="tabular-nums">{formatoPesos(Math.round((x.total - (totalRetenciones ?? 0)) * 100) / 100)}</span>
                </div>
                <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-950">
                  Cuando suban el extracto, el pago de esta compañía por ese importe se une solo a este. Si no coincide, abrí el pago del banco y tocá <strong>Unir</strong>.
                </p>
              </>
            )}
            {/* Con lo que se va escribiendo: tiene que dar la diferencia */}
            {!esperado && x.facturas.length > 0 && totalRetenciones !== null && (
              Math.abs(x.diferencia - totalRetenciones) <= TOLERANCIA_RETENCIONES ? (
                <p className="text-xs font-semibold text-teal-700">
                  Cierra con la diferencia
                  {Math.abs(x.diferencia - totalRetenciones) > 0.01 ? ` (diferencia chica de ${formatoPesos(Math.abs(x.diferencia - totalRetenciones))}, se acepta)` : ''}.
                </p>
              ) : (
                <p className="text-xs font-semibold text-orange-800">
                  No cierra: {x.diferencia - totalRetenciones > 0 ? 'faltan' : 'sobran'} {formatoPesos(Math.abs(x.diferencia - totalRetenciones))}.
                </p>
              )
            )}
            {i.fechaAcreditacion && i.fechaAcreditacion !== i.fecha && (
              <p className="mt-2 rounded-lg bg-fondo px-3 py-2 text-xs text-slate-600">
                Fecha de pago del cheque: <strong>{formatoFecha(i.fechaAcreditacion)}</strong>. Desde ese día se puede depositar, hasta 30 días después; se acredita cuando el banco lo compensa.
              </p>
            )}
            {x.estado === 'para_cobrar' && (
              <button type="button" onClick={cobrar} className="mt-2 w-full rounded-lg bg-esmeralda px-3 py-2 text-sm font-semibold text-white hover:bg-teal-600">
                Conciliar: pasar las facturas a cobradas ({formatoFecha(i.fecha)})
              </button>
            )}
            {x.estado === 'cobrado' && <p className="text-xs font-semibold text-teal-800">Las facturas ya están cobradas.</p>}
            {x.estado === 'cobrado' &&
              (deshaciendo ? (
                <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50 p-2.5 text-xs text-orange-900">
                  <p>
                    {cobradasAca.length === 1 ? 'La factura vuelve' : `Las ${cobradasAca.length} facturas vuelven`} a figurar sin cobrar y el pago queda listo para revisarlo y volver a conciliarlo.
                  </p>
                  <div className="flex gap-2">
                    <button type="button" onClick={deshacerConciliacion} className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white hover:bg-orange-700">
                      Deshacer
                    </button>
                    <button type="button" onClick={() => setDeshaciendo(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700">
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setDeshaciendo(true)} className="text-xs font-semibold text-orange-700 hover:underline">
                  Deshacer la conciliación
                </button>
              ))}
            <label className="block pt-2 text-xs font-semibold text-slate-600">
              Nota
              <input
                key={i.id}
                defaultValue={i.notas}
                onBlur={(e) => e.target.value !== i.notas && onCambiar({ notas: e.target.value })}
                className={`${claseSelect} mt-1 block w-full font-normal`}
              />
            </label>
            <button
              type="button"
              disabled={terminando}
              onClick={() => void listo()}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-marca px-3 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-60"
            >
              {terminando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {terminando ? 'Guardando…' : 'Guardar y cerrar'}
            </button>
            <button
              type="button"
              onClick={() => {
                onCambiar({ descartado: !i.descartado })
                onCerrar()
              }}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {i.descartado ? 'Volver a tenerlo en cuenta' : esperado ? 'Descartar el pago esperado' : 'Descartar (no es pago de una compañía)'}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
