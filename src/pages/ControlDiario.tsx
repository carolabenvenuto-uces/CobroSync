import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { EnEsperaAuditoria } from '../components/EnEspera'
import { FileSpreadsheet, Info, X } from 'lucide-react'
import { BadgeEtapa, ETAPAS_ACTIVAS, nombreEtapa, quienEtapa } from '../components/ui/Badges'
import { EncabezadoPagina } from '../components/ui/Card'
import { AvisoFiltroTarjeta, TarjetaFiltro, type TonoTarjeta } from '../components/ui/TarjetaFiltro'
import { Tabla, type Columna } from '../components/ui/Tabla'
import { useApp } from '../context/AppContext'
import { ultimoReclamo } from '../domain/reclamos'
import { calcularSemaforo, enGrupo, GRUPOS_SALDO, type GrupoSaldo } from '../domain/semaforo'
import { saldoFactura } from '../domain/importes'
import { claveSiniestro, contarPorSiniestro } from '../domain/siniestros'
import type { Comprobante, Etapa } from '../domain/tipos'
import { diasHabiles } from '../lib/fechas'
import { descargarExcel, fechaExcel } from '../lib/exportar'
import { formatoComprobante, formatoFecha, formatoPesos, MESES } from '../lib/formato'
import { filasDeDatosErp, importarErp } from '../services/erp'
import { EliminarCargados } from '../components/EliminarCargados'
import { agregarAQuiterEnGoogle, conectadoAGoogle } from '../services/google'
import { leerArchivo } from '../services/planilla'

/** "2026-10 · Octubre": así el filtro de mes queda ordenado. */
const ORDEN_ETAPAS: Etapa[] = [...ETAPAS_ACTIVAS, 'cobrado', 'no_aplica', 'nota_credito']

/** Las tarjetas de arriba: a quién le toca cada factura pendiente (el texto es el del filtro "Le toca a") */
const QUIEN: { quien: string; titulo: string; tono: TonoTarjeta; etapas: Etapa[] }[] = [
  { quien: 'Sucursal', titulo: 'Le toca a la sucursal', tono: 'ambar', etapas: ['doc_pendiente', 'doc_atrasada', 'doc_observada'] },
  { quien: 'Cobranzas', titulo: 'Le toca a Cobranzas', tono: 'indigo', etapas: ['en_revision', 'pres_pendiente'] },
  { quien: 'Compañía', titulo: 'En la compañía', tono: 'celeste', etapas: ['al_dia', 'vencida'] },
]
const mesDeFecha = (iso: string) => `${iso.slice(0, 7)} · ${MESES[Number(iso.slice(5, 7)) - 1]}`

function avisoNc(c: Comprobante): string {
  if (c.tipo === 'FC') return c.anulacionInformada && c.estado !== 'anulada' ? 'Anulación informada' : c.acreditado ? 'NC parcial' : ''
  return c.ncInformada ? 'Informada' : 'Sin aviso'
}

/**
 * Control diario: la hoja "Diario" de la planilla, con el estado calculado y el legajo a un clic.
 * Para Gerencia es "Detalle de facturas": la misma tabla, solo para consultar (por si necesita buscar una).
 */
export default function ControlDiario() {
  const { datos, hoy, rol, fuente, abrirLegajo, agregarDelErp, actualizarComprobante, registrarEvento } = useApp()
  const { aseguradoras, meta } = datos!
  const [params, setParams] = useSearchParams()
  const soloConsulta = rol === 'gerencia'
  // Todas las sucursales: la sucursal se filtra desde la columna de la tabla
  const comprobantes = datos!.comprobantes
  const porSiniestro = useMemo(() => contarPorSiniestro(datos!.comprobantes), [datos])
  const entradaErp = useRef<HTMLInputElement>(null)
  const [mensajeErp, setMensajeErp] = useState<{ texto: string; error?: boolean } | null>(null)

  const nombreCompania = useMemo(
    () => Object.fromEntries(aseguradoras.map((a) => [a.id, a.nombre])) as Record<string, string>,
    [aseguradoras],
  )

  // Desde las tarjetas del Resumen llega ?grupo=vencido (o sin_presentar, al_dia, pendiente)
  const grupoParam = params.get('grupo')
  const grupo = grupoParam && grupoParam in GRUPOS_SALDO ? (grupoParam as GrupoSaldo) : null
  const filas = useMemo(
    () =>
      comprobantes
        .map((c) => ({ c, s: calcularSemaforo(c, hoy) }))
        .filter((x) => !grupo || enGrupo(grupo, x.s.etapa, saldoFactura(x.c))),
    [comprobantes, hoy, grupo],
  )
  function quitarGrupo() {
    const nuevos = new URLSearchParams(params)
    nuevos.delete('grupo')
    setParams(nuevos)
  }
  type Fila = (typeof filas)[number]

  // Cuándo se cargó el Excel de Quiter por última vez (para la franja de arriba)
  // el texto viejo y el nuevo de la carga del Excel de Quiter
  const ERP = /cargada desde (el Excel del ERP|Quiter)$/
  // la última carga: la que guarda el servidor (aunque no trajera facturas nuevas) o la de las facturas cargadas
  const [cargadoAhora, setCargadoAhora] = useState(false)
  const ultimaCarga = useMemo(
    () =>
      [cargadoAhora ? hoy : '', meta.ultimaCargaQuiter ?? '', comprobantes.reduce((m, c) => c.eventos.reduce((n, e) => (ERP.test(e.texto) && e.fecha > n ? e.fecha : n), m), '')].reduce(
        (a, b) => (b > a ? b : a),
        '',
      ),
    [comprobantes, meta.ultimaCargaQuiter, cargadoAhora, hoy],
  )

  // Arranca sin filtros (todas las facturas), salvo que venga uno desde un aviso o un enlace
  const filtrosIniciales = Object.fromEntries([...params.entries()].filter(([k]) => k !== 'grupo'))

  const [eliminar, setEliminar] = useState(false)
  async function cargarErp(archivo: File | undefined) {
    if (!archivo) return
    setMensajeErp({ texto: `Leyendo ${archivo.name}…` })
    try {
      const texto = await leerArchivo(archivo, /quiter|erp|factur/i)
      const r = importarErp(texto, datos!.comprobantes, aseguradoras, meta.sucursales, hoy)
      // Las facturas que la sucursal ya escaneó (PDF en espera) entran con sus documentos
      const unidas = agregarDelErp(r.nuevas)
      setCargadoAhora(true)
      // Notas de crédito que la sucursal había avisado: total → anula; parcial → resta del saldo
      r.vinculadas.forEach(({ facturaId, ncId, tipo, importe }) => {
        const nc = r.nuevas.find((x) => x.id === ncId)
        const factura = datos!.comprobantes.find((x) => x.id === facturaId)
        const numero = nc ? formatoComprobante(nc) : ''
        if (tipo === 'total') {
          actualizarComprobante(facturaId, { estado: 'anulada', anulacionInformada: null })
          registrarEvento(facturaId, 'nota_credito', `Anulada con la nota de crédito ${numero} (vinculada al cargar el Excel de Quiter)`)
        } else {
          actualizarComprobante(facturaId, { acreditado: (factura?.acreditado ?? 0) + importe, anulacionInformada: null })
          registrarEvento(facturaId, 'nota_credito', `Nota de crédito parcial ${numero} por ${formatoPesos(importe)} (vinculada al cargar el Excel de Quiter)`)
        }
      })
      const resumen = `Se agregaron ${r.nuevas.length} comprobantes nuevos (las facturas quedan en "Doc. pendiente"). ${unidas ? `${unidas} ya tenían sus PDF subidos por la sucursal y quedan "En revisión". ` : ''}${r.vinculadas.length ? `${r.vinculadas.length} notas de crédito se vincularon con lo que había avisado la sucursal. ` : ''}${r.repetidas} ya estaban cargados y ${r.ignoradas} filas no eran de compañías de seguros o no se pudieron leer.`
      // Con Google, las mismas filas van también al final de la pestaña Quiter de la planilla de control
      let enPlanilla = ''
      if (conectadoAGoogle()) {
        setMensajeErp({ texto: `${resumen} Agregando las filas a la pestaña Quiter de la planilla…` })
        try {
          // Solo las filas de compañías de seguros, como cuando se filtraba el Excel a mano
          const q = await agregarAQuiterEnGoogle(filasDeDatosErp(texto, aseguradoras, meta.sucursales))
          if (q.configurada) enPlanilla = ` En la planilla: ${q.agregadas} filas nuevas en Quiter (solo de compañías de seguros).`
        } catch (e) {
          enPlanilla = ` No se pudo agregar a la pestaña Quiter de la planilla (${e instanceof Error ? e.message : 'error'}): hay que pegarlas a mano como siempre.`
        }
      }
      setMensajeErp({ texto: `${resumen}${enPlanilla}` })
    } catch (e) {
      setMensajeErp({ texto: e instanceof Error ? e.message : 'No se pudo leer el archivo.', error: true })
    }
    if (entradaErp.current) entradaErp.current.value = ''
  }

  const diasHasta = (desde: string, hasta: string | null) =>
    hasta ? <span className="block text-[11px] text-slate-400">{diasHabiles(desde, hasta)} {diasHabiles(desde, hasta) === 1 ? 'día hábil' : 'días hábiles'}</span> : null

  const columnas: Columna<Fila>[] = [
    {
      clave: 'mes',
      titulo: 'Fecha',
      orden: (x) => x.c.fecha,
      filtro: (x) => mesDeFecha(x.c.fecha),
      celda: (x) => <span className="whitespace-nowrap">{formatoFecha(x.c.fecha)}</span>,
    },
    { clave: 'ref', titulo: 'Ref.', oculta: true, orden: (x) => x.c.ref, celda: (x) => <span className="text-slate-500">{x.c.ref}</span> },
    { clave: 'sucursal', titulo: 'Sucursal', filtro: (x) => x.c.sucursal, celda: (x) => <span className="whitespace-nowrap">{x.c.sucursal}</span> },
    {
      clave: 'comprobante', movil: 'titulo',
      titulo: 'Comprobante',
      filtro: (x) => (x.c.tipo === 'NC' ? 'Nota de crédito' : 'Factura'),
      celda: (x) => <span className="whitespace-nowrap font-medium">{formatoComprobante(x.c)}</span>,
    },
    {
      // Compañía arriba y siniestro abajo: una columna menos para que la tabla entre a lo ancho
      clave: 'compania',
      titulo: 'Compañía / siniestro',
      filtro: (x) => nombreCompania[x.c.aseguradoraId] ?? x.c.aseguradoraId,
      celda: (x) => {
        const n = porSiniestro.get(claveSiniestro(x.c)) ?? 0
        return (
          <div className="whitespace-nowrap">
            {nombreCompania[x.c.aseguradoraId]}
            {x.c.siniestro && (
              <div className="text-[11px] text-slate-500">
                {x.c.siniestro}
                {n > 1 && <span className="ml-1 rounded bg-slate-100 px-1 font-semibold text-slate-600" title="Facturas del mismo siniestro (facturación parcial)">{n} facturas</span>}
              </div>
            )}
          </div>
        )
      },
    },
    { clave: 'patente', titulo: 'Patente', oculta: true, celda: (x) => <span className="whitespace-nowrap text-slate-600">{x.c.patente}</span> },
    {
      clave: 'total',
      titulo: 'Total',
      derecha: true,
      orden: (x) => x.c.total,
      celda: (x) => <span className={`whitespace-nowrap font-semibold tabular-nums ${x.c.total < 0 ? 'text-sem-rojo' : ''}`}>{formatoPesos(x.c.total)}</span>,
    },
    {
      clave: 'subida', movil: 'no',
      oculta: true,
      titulo: 'Subida',
      orden: (x) => x.c.fechaDrive,
      celda: (x) => (
        <span className="whitespace-nowrap">
          {formatoFecha(x.c.fechaDrive)}
          {diasHasta(x.c.fecha, x.c.fechaDrive)}
        </span>
      ),
    },
    {
      clave: 'aprobada', movil: 'no',
      oculta: true,
      titulo: 'Doc. aprobada',
      orden: (x) => x.c.fechaAprobacion ?? null,
      celda: (x) => (
        <span className="whitespace-nowrap">
          {formatoFecha(x.c.fechaAprobacion ?? null)}
          {diasHasta(x.c.fecha, x.c.fechaAprobacion ?? null)}
        </span>
      ),
    },
    {
      clave: 'presentacion', movil: 'no',
      oculta: true,
      titulo: 'Presentación',
      orden: (x) => x.c.fechaPresentacion,
      celda: (x) => (
        <span className="whitespace-nowrap">
          {formatoFecha(x.c.fechaPresentacion)}
          {diasHasta(x.c.fecha, x.c.fechaPresentacion)}
        </span>
      ),
    },
    { clave: 'vto', titulo: 'Vto.', oculta: true, orden: (x) => x.c.vencimiento, celda: (x) => <span className="whitespace-nowrap">{formatoFecha(x.c.vencimiento)}</span> },
    { clave: 'cobro', titulo: 'Cobro', oculta: true, orden: (x) => x.c.fechaCobro, celda: (x) => <span className="whitespace-nowrap">{formatoFecha(x.c.fechaCobro)}</span> },
    {
      // Las cuatro etapas en una sola columna; las fechas sueltas se pueden mostrar con "Columnas"
      clave: 'avance', movil: 'ancha',
      titulo: 'Avance',
      orden: (x) => pasosHechos(x.c),
      celda: (x) => <Avance c={x.c} />,
    },
    { clave: 'quien', titulo: 'Le toca a', oculta: true, filtro: (x) => quienEtapa(x.s.etapa), celda: (x) => <span className="text-xs">{quienEtapa(x.s.etapa)}</span> },
    {
      clave: 'estado', movil: 'accion',
      titulo: 'Estado',
      filtro: (x) => nombreEtapa(x.s.etapa, x.c.aseguradoraId),
      // en el orden en que avanza una factura (también para las opciones del filtro)
      orden: (x) => ORDEN_ETAPAS.indexOf(x.s.etapa),
      celda: (x) => (
        <div title={x.s.detalle.join(' · ')}>
          <BadgeEtapa etapa={x.s.etapa} aseguradoraId={x.c.aseguradoraId} />
          {x.c.pausa && <div className="mt-0.5 text-[11px] font-semibold text-sky-800">En pausa · {x.c.pausa.motivo === 'Otro' ? x.c.pausa.comentario : x.c.pausa.motivo}</div>}
          {x.c.reclamos.length > 0 && <div className="mt-0.5 text-[11px] text-slate-500">{x.c.reclamos.length} reclamo(s)</div>}
          {avisoNc(x.c) === 'Sin aviso' && <div className="mt-0.5 text-[11px] font-semibold text-sem-rojo">NC sin aviso</div>}
        </div>
      ),
    },
    {
      clave: 'nc', movil: 'no',
      oculta: true,
      titulo: 'Aviso de NC',
      filtro: (x) => avisoNc(x.c),
      celda: (x) =>
        avisoNc(x.c) ? (
          <span className={`whitespace-nowrap text-xs ${avisoNc(x.c) === 'Sin aviso' ? 'font-semibold text-sem-rojo' : 'text-slate-600'}`}>{avisoNc(x.c)}</span>
        ) : null,
    },
    { clave: 'obs', titulo: 'Observaciones', oculta: true, celda: (x) => <span className="block max-w-56 truncate text-xs text-slate-600">{x.c.observaciones}</span> },
  ]

  function exportar(lista: Fila[]) {
    descargarExcel(
      `control-diario-${hoy}`,
      ['Fecha', 'Ref.', 'Sucursal', 'CTE.', 'Número', 'Compañía', 'Siniestro', 'Patente', 'Total', 'Subida', 'Doc. aprobada', 'Días hábiles', 'Presentación', 'Días hábiles', 'Vto.', 'Fecha de cobro', 'Estado', 'Le toca a', 'Aviso de NC', 'Reclamos', 'Último reclamo', 'Observaciones'],
      lista.map(({ c, s }) => [
        fechaExcel(c.fecha),
        c.ref,
        c.sucursal,
        `${c.tipo} E`,
        `${c.puntoVenta} - ${c.numero}`,
        nombreCompania[c.aseguradoraId],
        c.siniestro || null,
        c.patente || null,
        c.total,
        fechaExcel(c.fechaDrive),
        fechaExcel(c.fechaAprobacion ?? null),
        c.fechaAprobacion ? diasHabiles(c.fecha, c.fechaAprobacion) : null,
        fechaExcel(c.fechaPresentacion),
        c.fechaPresentacion ? diasHabiles(c.fecha, c.fechaPresentacion) : null,
        fechaExcel(c.vencimiento),
        fechaExcel(c.fechaCobro),
        nombreEtapa(s.etapa),
        quienEtapa(s.etapa),
        avisoNc(c) || null,
        c.reclamos.length || null,
        fechaExcel(ultimoReclamo(c)),
        c.observaciones || null,
      ]),
    )
  }

  return (
    <>
      <EncabezadoPagina
        titulo={soloConsulta ? 'Detalle de facturas' : 'Control diario'}
        subtitulo="Todas las facturas y notas de crédito"
        acciones={rol === 'auditoria' ? <EnEsperaAuditoria /> : undefined}
      />

      {/* Lo primero del día: cargar el Excel de Quiter */}
      {!soloConsulta && (
        <div
          className={`mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 ${
            ultimaCarga === hoy ? 'border-esmeralda/30 bg-esmeralda/5' : 'border-sem-amarillo/40 bg-amber-50'
          }`}
        >
          <FileSpreadsheet className={`h-6 w-6 shrink-0 ${ultimaCarga === hoy ? 'text-teal-600' : 'text-amber-600'}`} />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-noche">Excel de Quiter</div>
            <div className={`text-sm ${ultimaCarga === hoy ? 'text-teal-800' : 'text-amber-900'}`}>
              {ultimaCarga === hoy ? 'Cargado hoy.' : `Todavía no se cargó hoy${ultimaCarga ? ` · la última carga fue el ${formatoFecha(ultimaCarga)}` : ''}.`}
            </div>
          </div>
          <input ref={entradaErp} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => cargarErp(e.target.files?.[0])} />
          <button
            type="button"
            onClick={() => entradaErp.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-marca-oscuro"
            title="Excel de facturas exportado de Quiter (.xlsx o CSV)"
          >
            <FileSpreadsheet className="h-4 w-4" /> Cargar Excel de Quiter
          </button>
          <button
            type="button"
            onClick={() => setEliminar(true)}
            className="text-xs font-semibold text-slate-500 hover:text-red-700 hover:underline"
            title="Para comprobantes que entraron por error (por ejemplo, de otra empresa que usa Quiter)"
          >
            Eliminar cargados por error
          </button>
        </div>
      )}
      {eliminar && <EliminarCargados onCerrar={() => setEliminar(false)} />}

      {mensajeErp && (
        <div
          className={`mb-4 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${
            mensajeErp.error ? 'border-sem-rojo/30 bg-sem-rojo/5 text-red-900' : 'border-marca/20 bg-marca/5 text-indigo-900'
          }`}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            {mensajeErp.texto}
            {!mensajeErp.error && fuente.tipo !== 'google' && (
              <div className="mt-1 text-xs">
                Es una vista previa: <strong>no se guarda</strong> y se pierde al recargar la página. Guardarlo queda para la etapa 2 (Google).
              </div>
            )}
          </div>
          <button type="button" onClick={() => setMensajeErp(null)} aria-label="Cerrar" className="text-slate-500 hover:text-noche">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Arriba, lo que importa: dónde está cada factura pendiente. Cada tarjeta filtra la tabla */}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {QUIEN.map((q) => {
          const lista = filas.filter((x) => q.etapas.includes(x.s.etapa))
          const activa = params.get('quien') === q.quien
          return (
            <TarjetaFiltro
              key={q.quien}
              titulo={q.titulo}
              cantidad={lista.length}
              tono={q.tono}
              activa={activa}
              otraActiva={!activa && QUIEN.some((o) => params.get('quien') === o.quien)}
              onClick={() => setParams(activa ? {} : { quien: q.quien })}
            >
              <div className="mt-2 flex flex-wrap gap-1.5">
                {q.etapas.map((e) => {
                  const n = lista.filter((x) => x.s.etapa === e).length
                  return n ? (
                    <span key={e} className="inline-flex items-center gap-1">
                      <BadgeEtapa etapa={e} />
                      <span className="text-xs font-bold tabular-nums text-slate-600">{n}</span>
                    </span>
                  ) : null
                })}
                {lista.length === 0 && <span className="text-xs text-slate-400">Nada pendiente</span>}
              </div>
            </TarjetaFiltro>
          )
        })}
      </div>
      <AvisoFiltroTarjeta
        texto={QUIEN.find((q) => params.get('quien') === q.quien)?.titulo.toLowerCase().replace(/^./, (l) => l.toUpperCase()) ?? null}
        onQuitar={() => setParams({})}
      />

      {grupo && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Mostrando:</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-marca/10 px-3 py-1 font-semibold text-marca">
            {GRUPOS_SALDO[grupo]}
            <button type="button" onClick={quitarGrupo} aria-label="Ver todas las facturas" className="hover:text-noche">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
          <span className="text-xs text-slate-500">Se pueden sumar los filtros de cada columna (estado, compañía, mes…).</span>
        </div>
      )}

      <Tabla
        id={soloConsulta ? 'detalle-v2' : 'control-diario-v2'}
        key={params.toString()}
        filas={filas}
        columnas={columnas}
        clave={(x) => x.c.id}
        onFila={(x) => abrirLegajo(x.c.id)}
        buscar={(x) => [x.c.ref, formatoComprobante(x.c), x.c.siniestro, x.c.patente, x.c.observaciones].join(' ')}
        textoBusqueda="Buscar por ref., número de factura, siniestro, patente u observación"
        filtrosIniciales={filtrosIniciales}
        ordenInicial={{ clave: 'mes', dir: 'desc' }}
        exportar={exportar}
        resumen={(l) => (
          <>
            <strong>{l.length.toLocaleString('es-AR')}</strong> comprobantes · <strong>{formatoPesos(l.reduce((s, x) => s + x.c.total, 0))}</strong>
          </>
        )}
        vacio="No hay comprobantes con estos filtros."
      />
    </>
  )
}

const PASOS: { titulo: string; fecha: (c: Comprobante) => string | null }[] = [
  { titulo: 'Subida', fecha: (c) => c.fechaDrive },
  { titulo: 'Aprobada', fecha: (c) => c.fechaAprobacion ?? null },
  { titulo: 'Presentada', fecha: (c) => c.fechaPresentacion },
  { titulo: 'Cobrada', fecha: (c) => c.fechaCobro },
]
const pasosHechos = (c: Comprobante) => (c.tipo === 'NC' ? -1 : PASOS.filter((p) => p.fecha(c)).length)

/**
 * Avance de la factura en una línea: cuatro pasos (subida, aprobada, presentada, cobrada) y, debajo,
 * el último que se hizo con su fecha. Al pasar el mouse se ven todas las fechas.
 */
function Avance({ c }: { c: Comprobante }) {
  if (c.tipo === 'NC') return <span className="text-xs text-slate-400">—</span>
  const hechos = PASOS.map((p) => p.fecha(c))
  const ultimo = hechos.reduce((u, f, i) => (f ? i : u), -1)
  const detalle = PASOS.map((p, i) => `${p.titulo}: ${hechos[i] ? formatoFecha(hechos[i]) : 'pendiente'}`).join('\n') + (c.vencimiento ? `\nVence: ${formatoFecha(c.vencimiento)}` : '')
  let texto = 'Sin subir'
  if (ultimo >= 0) texto = `${PASOS[ultimo].titulo} ${formatoFecha(hechos[ultimo])}`
  if (ultimo === 2 && c.vencimiento) texto += ` · vence ${formatoFecha(c.vencimiento)}`
  return (
    <div className="min-w-36" title={detalle}>
      <div className="flex items-center gap-1" aria-label={detalle}>
        {PASOS.map((p, i) => (
          <span key={p.titulo} className={`h-1.5 flex-1 rounded-full ${i <= ultimo ? (ultimo === 3 ? 'bg-sem-verde' : 'bg-marca') : 'bg-slate-200'}`} />
        ))}
      </div>
      <div className="mt-1 whitespace-nowrap text-[11px] text-slate-500">{texto}</div>
    </div>
  )
}
