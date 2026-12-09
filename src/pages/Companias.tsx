import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Info, Mail, MonitorUp, Pause, Play, Plus, Upload, X } from 'lucide-react'
import { ListaEditable } from '../components/ListaEditable'
import { AccesoPlataforma } from './DatosCompanias'
import { EncabezadoPagina } from '../components/ui/Card'
import { Tabla, type Columna } from '../components/ui/Tabla'
import { useApp } from '../context/AppContext'
import { prefijos } from '../domain/canal'
import { BadgeCanal, CeldaQueAbre, CeldaQuieta, EnlacesPlataforma, TextoAcceso, TITULO_DATO, textoCanal, type DatoCompania } from '../components/BadgeCanal'
import type { Aseguradora } from '../domain/tipos'
import { enOrden } from '../lib/enOrden'
import { descargarExcel } from '../lib/exportar'
import { separarLista, unirLista } from '../lib/listas'
import { importarCompanias } from '../services/companias'
import { guardarAseguradorasEnGoogle } from '../services/google'
import { leerArchivo } from '../services/planilla'

/** "30500037217" → "30-50003721-7" */
export function formatoCuit(cuit: string | undefined): string {
  const d = (cuit ?? '').replace(/\D/g, '')
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d
}

/**
 * Datos de cada compañía, como las pestañas "CP" e "Info. Compañías" de la planilla:
 * razón social, CUIT, plazo de pago y a qué correos se presenta y se reclama.
 */
export default function Companias() {
  const { datos, fuente, hoy, actualizarAseguradoras, cambiarAseguradora } = useApp()
  const { aseguradoras, comprobantes } = datos!
  const entrada = useRef<HTMLInputElement>(null)
  const [mensaje, setMensaje] = useState<{ texto: string; error?: boolean } | null>(null)

  // Facturas del año en curso: el período se aclara en el título de la columna y en la ficha
  const anio = hoy.slice(0, 4)
  const facturas = useMemo(() => {
    const r: Record<string, number> = {}
    for (const c of comprobantes) if (c.tipo === 'FC' && c.fecha.startsWith(anio)) r[c.aseguradoraId] = (r[c.aseguradoraId] ?? 0) + 1
    return r
  }, [comprobantes, anio])

  async function cargar(archivo: File | undefined) {
    if (!archivo) return
    try {
      const r = importarCompanias(await leerArchivo(archivo, /^cp$|compa/i), aseguradoras)
      actualizarAseguradoras(r.aseguradoras)
      // Con Google, los datos quedan guardados para todos
      if (fuente.tipo === 'google') await guardarAseguradorasEnGoogle(r.aseguradoras, true)
      setMensaje({ texto: `Se completaron ${r.actualizadas} compañías. ${r.sinCoincidencia ? `${r.sinCoincidencia} filas no coincidieron con ninguna compañía de las facturas.` : ''}` })
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : 'No se pudo leer el archivo.', error: true })
    }
    if (entrada.current) entrada.current.value = ''
  }

  // Canal de presentación y tolerancia para reclamar: se cambian acá mismo y se guardan para todo el sector
  async function cambiar(a: Aseguradora, cambios: Partial<Aseguradora>) {
    cambiarAseguradora(a.id, cambios)
    try {
      if (fuente.tipo === 'google') await enOrden(() => guardarAseguradorasEnGoogle([{ id: a.id, ...cambios } as Aseguradora], true, true))
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : 'No se pudo guardar el cambio.', error: true })
    }
  }

  // Lo que hace falta para presentar y reclamar sin buscar el dato a mano
  const faltan = (a: Aseguradora) =>
    [
      !a.cuit && 'CUIT',
      (a.canal === 'portal' || a.canal === 'ambas') && !a.portalUrl && 'enlace a la plataforma',
      a.canal !== 'portal' && !a.email && 'mail',
      !(a.emailReclamos || a.email) && 'mail de reclamos',
    ].filter((x): x is string => !!x)

  const correo = (texto: string | undefined) =>
    texto ? (
      <span className="block max-w-72 truncate text-xs text-slate-700" title={texto}>
        {texto}
      </span>
    ) : (
      <span className="text-xs text-slate-400">—</span>
    )

  const [abierta, setAbierta] = useState<string | null>(null)
  const ficha = aseguradoras.find((a) => a.id === abierta) ?? null
  const [solo, setSolo] = useState<DatoCompania[] | undefined>()
  const abrir = (a: Aseguradora, d?: DatoCompania[]) => {
    setSolo(d)
    setAbierta(a.id)
  }
  const celda = (a: Aseguradora, d: DatoCompania, contenido: ReactNode) => <CeldaQueAbre onAbrir={() => abrir(a, [d])}>{contenido}</CeldaQueAbre>
  const [verPausadas, setVerPausadas] = useState(false)
  const [nueva, setNueva] = useState(false)
  const pausadas = aseguradoras.filter((a) => a.pausada).length
  const visibles = aseguradoras.filter((a) => !!a.pausada === verPausadas)

  // Alta de una compañía: con el nombre alcanza; el resto se completa en su ficha
  async function darDeAlta(datosNuevos: Pick<Aseguradora, 'nombre' | 'razonSocial' | 'cuit' | 'plazoPagoDias'>) {
    const base = datosNuevos.nombre
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    let id = base || 'compania'
    for (let n = 2; aseguradoras.some((a) => a.id === id); n++) id = `${base}-${n}`
    const a: Aseguradora = { id, email: '', canal: 'portal', ...datosNuevos }
    actualizarAseguradoras([...aseguradoras, a])
    setNueva(false)
    setVerPausadas(false)
    setSolo(undefined)
    setAbierta(id)
    try {
      if (fuente.tipo === 'google') await guardarAseguradorasEnGoogle([a])
      setMensaje({ texto: `Se dio de alta ${a.nombre}. Falta completar cómo se presenta y los contactos.` })
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : 'No se pudo dar de alta.', error: true })
    }
  }

  // En la tabla, lo que se mira de un vistazo; el resto (CUIT, correos, plataforma) en la ficha de cada una
  const columnas: Columna<Aseguradora>[] = [
    {
      clave: 'nombre', movil: 'titulo',
      titulo: 'Compañía',
      orden: (a) => a.nombre,
      filtro: (a) => a.nombre,
      celda: (a) => (
        <div>
          <div className="whitespace-nowrap font-semibold">{a.nombre}</div>
          {a.razonSocial && <div className="text-[11px] text-slate-500">{a.razonSocial}</div>}
        </div>
      ),
    },
    {
      clave: 'canal',
      titulo: 'Se presenta por',
      filtro: (a) => textoCanal(a),
      celda: (a) => celda(a, 'canal', <BadgeCanal a={a} />),
    },
    { clave: 'plataformas', titulo: 'Plataformas', celda: (a) => celda(a, 'enlaces', <EnlacesPlataforma a={a} />) },
    {
      clave: 'acceso',
      titulo: 'Acceso',
      filtro: (a) => (a.usuarioPlataforma || a.clavePlataforma ? 'Cargado' : 'Sin cargar'),
      celda: (a) => celda(a, 'acceso', <TextoAcceso a={a} />),
    },
    { clave: 'email', titulo: 'Mails para presentar', celda: (a) => celda(a, 'email', correo(a.email)) },
    { clave: 'reclamos', titulo: 'Mails para reclamos', celda: (a) => celda(a, 'reclamos', correo(a.emailReclamos)) },
    {
      clave: 'plazo',
      titulo: 'Plazo de pago',
      orden: (a) => a.plazoPagoDias,
      filtro: (a) => `${a.plazoPagoDias} días`,
      celda: (a) => celda(a, 'plazo', <span className="whitespace-nowrap">{a.plazoPagoDias} días</span>),
    },
    {
      clave: 'tolerancia',
      titulo: 'Tolerancia para reclamar',
      orden: (a) => a.toleranciaReclamo ?? 0,
      celda: (a) => celda(a, 'tolerancia', <span className={`whitespace-nowrap ${a.toleranciaReclamo ? '' : 'text-slate-400'}`}>{a.toleranciaReclamo ? `${a.toleranciaReclamo} días` : 'Sin tolerancia'}</span>),
    },
    {
      clave: 'datos', movil: 'no',
      titulo: 'Datos',
      filtro: (a) => (faltan(a).length ? 'Incompletos' : 'Completos'),
      celda: (a) => {
        const f = faltan(a)
        if (!f.length) return <span className="text-xs text-teal-700">Completos</span>
        const texto = (
          <span className="text-xs font-semibold text-amber-700" title={`Falta: ${f.join(', ')}`}>
            Falta {f.join(', ')}
          </span>
        )
        // Se abre justo lo que falta, para completarlo
        const datos = f.map((x) => ({ CUIT: 'cuit', 'enlace a la plataforma': 'enlaces', mail: 'email', 'mail de reclamos': 'reclamos' } as Record<string, DatoCompania>)[String(x)]).filter(Boolean)
        return <CeldaQueAbre onAbrir={() => abrir(a, datos)}>{texto}</CeldaQueAbre>
      },
    },
    { clave: 'facturas', titulo: `Facturas ${anio}`, derecha: true, orden: (a) => facturas[a.id] ?? 0, celda: (a) => <CeldaQuieta>{(facturas[a.id] ?? 0).toLocaleString('es-AR')}</CeldaQuieta> },
    { clave: 'cuit', titulo: 'CUIT', oculta: true, celda: (a) => celda(a, 'cuit', <span className="whitespace-nowrap tabular-nums">{formatoCuit(a.cuit) || '—'}</span>) },
  ]

  function exportar(lista: Aseguradora[]) {
    descargarExcel(
      'companias',
      ['Compañía', 'Razón social', 'CUIT', 'Plazo de pago (días)', 'Mail para presentar', 'Mail para reclamar'],
      lista.map((a) => [a.nombre, a.razonSocial ?? null, formatoCuit(a.cuit) || null, a.plazoPagoDias, a.email || null, a.emailReclamos ?? null]),
    )
  }

  return (
    <>
      <EncabezadoPagina
        titulo="Compañías"
        subtitulo="Cómo se presenta y cuándo paga cada compañía"
        acciones={
          <>
            <input ref={entrada} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => cargar(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => setNueva(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-marca px-3 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro"
            >
              <Plus className="h-4 w-4" /> Nueva compañía
            </button>
            <button
              type="button"
              onClick={() => entrada.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-noche hover:bg-fondo"
              title='El Excel de la planilla (se toma la pestaña CP) o un CSV de "CP" o "Info. Compañías"'
            >
              <Upload className="h-4 w-4" /> Cargar desde la planilla
            </button>
          </>
        }
      />

      {fuente.tipo !== 'google' && (
        <p className="mb-3 flex items-center gap-1.5 text-xs text-slate-500">
          <Info className="h-3.5 w-3.5" /> Lo que se cargue de la planilla se lee solo en este navegador y no se guarda.
        </p>
      )}

      {mensaje && (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-sm ${mensaje.error ? 'border-sem-rojo/30 bg-sem-rojo/5 text-red-900' : 'border-esmeralda/30 bg-esmeralda/5 text-teal-900'}`}
        >
          {mensaje.texto}
        </div>
      )}

      {(pausadas > 0 || verPausadas) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => setVerPausadas(false)}
            className={`rounded-full px-3 py-1 font-semibold ${!verPausadas ? 'bg-noche text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            Activas ({aseguradoras.length - pausadas})
          </button>
          <button
            type="button"
            onClick={() => setVerPausadas(true)}
            className={`rounded-full px-3 py-1 font-semibold ${verPausadas ? 'bg-noche text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            Pausadas ({pausadas})
          </button>
          {verPausadas && <span className="text-xs text-slate-500">Ya no se usan; se pueden reactivar desde su ficha.</span>}
        </div>
      )}

      <Tabla
        id="companias-v3"
        key={verPausadas ? 'pausadas' : 'activas'}
        filas={visibles}
        columnas={columnas}
        clave={(a) => a.id}
        onFila={(a) => abrir(a)}
        buscar={(a) => [a.nombre, a.razonSocial ?? '', a.cuit ?? '', a.email, a.emailReclamos ?? ''].join(' ')}
        textoBusqueda="Buscar por nombre, razón social, CUIT o correo"
        ordenInicial={{ clave: 'nombre', dir: 'asc' }}
        exportar={exportar}
        resumen={(l) => (
          <>
            <strong>{l.length}</strong> compañías
          </>
        )}
      />
      {nueva && <AltaCompania onCrear={darDeAlta} onCerrar={() => setNueva(false)} existentes={aseguradoras.map((a) => a.nombre.toLowerCase())} />}
      {ficha && <FichaCompania key={`${ficha.id}-${solo?.join() ?? 'todo'}`} solo={solo} a={ficha} facturas={facturas[ficha.id] ?? 0} anio={anio} onCambiar={(c) => cambiar(ficha, c)} onCerrar={() => setAbierta(null)} />}
    </>
  )
}

/** Ficha de una compañía: todos sus datos, y lo que Cobranzas cambia seguido (canal, plataforma, mails, tolerancia). */
function FichaCompania({
  a,
  facturas,
  anio,
  onCambiar,
  onCerrar,
  solo: soloInicial,
}: {
  a: Aseguradora
  facturas: number
  anio: string
  onCambiar: (c: Partial<Aseguradora>) => void
  onCerrar: () => void
  /** abre solo ese dato (desde una celda de la tabla) */
  solo?: DatoCompania[]
}) {
  const [solo, setSolo] = useState<DatoCompania[] | undefined>(soloInicial?.length ? soloInicial : undefined)
  const ver = (...d: DatoCompania[]) => !solo || d.some((x) => solo.includes(x))
  const [copiado, setCopiado] = useState<string | null>(null)
  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(texto)
      window.setTimeout(() => setCopiado(null), 1500)
    } catch {
      // sin portapapeles: queda a la vista para copiarlo a mano
    }
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-noche/30 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-ficha" onClick={onCerrar}>
      <div className={`max-h-[90vh] w-full ${solo ? 'max-w-2xl' : 'max-w-4xl'} overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-ficha" className="text-lg font-extrabold">
              {a.nombre}
            </h2>
            {a.pausada && <span className="mb-1 inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">Pausada</span>}
            <p className="text-xs text-slate-500">
              {solo ? (
                <>
                  {solo.map((d) => TITULO_DATO[d]).join(' · ')} ·{' '}
                  <button type="button" onClick={() => setSolo(undefined)} className="font-semibold text-marca hover:underline">
                    Ver toda la ficha
                  </button>
                </>
              ) : (
                <>
                  {a.razonSocial ?? 'Sin razón social'} · CUIT {formatoCuit(a.cuit) || 'sin cargar'} · {facturas.toLocaleString('es-AR')} facturas en {anio}
                </>
              )}
            </p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className={`mt-5 grid items-start gap-4 ${solo ? 'grid-cols-1' : 'md:grid-cols-2'}`}>
        {ver('cuit', 'plazo') && (
        <section className="flex flex-wrap gap-4 rounded-xl border border-slate-200 p-4 md:col-span-2">
          {ver('cuit') && (
          <label className="block text-xs font-semibold text-slate-600">
            CUIT
            <input
              key={`${a.id}-cuit`}
              defaultValue={formatoCuit(a.cuit)}
              placeholder="30-12345678-9"
              onBlur={(e) => {
                const v = e.target.value.replace(/\D/g, '')
                if (v !== (a.cuit ?? '').replace(/\D/g, '')) onCambiar({ cuit: v })
              }}
              className="mt-1 block w-44 rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums"
            />
          </label>
          )}
          {ver('plazo') && (
          <label className="block text-xs font-semibold text-slate-600">
            Plazo de pago
            <span className="mt-1 flex items-center gap-2">
              <input
                key={`${a.id}-plazo`}
                type="number"
                min={1}
                max={180}
                defaultValue={a.plazoPagoDias}
                onBlur={(e) => {
                  const v = Math.max(1, Number(e.target.value) || 0)
                  if (v !== a.plazoPagoDias) onCambiar({ plazoPagoDias: v })
                }}
                className="w-20 rounded-lg border border-slate-200 px-3 py-2 text-right text-sm tabular-nums"
              />
              <span className="font-normal text-slate-500">días desde la presentación</span>
            </span>
          </label>
          )}
        </section>
        )}
        {ver('canal', 'enlaces', 'email') && (
        <section className="space-y-3 rounded-xl border border-slate-200 p-4">
          {!solo && <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Presentación</h3>}
          {ver('canal') && (
          <>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={!!a.presentaSucursal} onChange={(e) => onCambiar({ presentaSucursal: e.target.checked })} />
            <span>
              <strong>La presenta la sucursal</strong>
              <span className="block text-xs text-slate-500">
                No se pide documentación ni pasa por Revisar y Presentar: la sucursal marca cuándo la presentó, con el número de OT. El cobro y los reclamos siguen en Cobranzas.
              </span>
            </span>
          </label>
          <div className="inline-flex flex-wrap gap-0.5 rounded-xl bg-slate-200/70 p-1 text-sm font-semibold" role="group" aria-label="Cómo se presenta">
            {(
              [
                ['mail', 'Por mail'],
                ['portal', 'Por plataforma'],
                ['ambas', 'Por las dos'],
              ] as const
            ).map(([canal, titulo]) => {
              const activo = (a.canal ?? 'mail') === canal
              return (
                <button
                  key={canal}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => !activo && onCambiar({ canal })}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${activo ? 'bg-white text-noche shadow-sm' : 'text-slate-500 hover:text-noche'}`}
                >
                  {canal !== 'portal' && <Mail className="h-4 w-4" />}
                  {canal !== 'mail' && <MonitorUp className="h-4 w-4" />} {titulo}
                </button>
              )
            })}
          </div>
          {a.canal === 'ambas' && (
            <div className="space-y-2 rounded-lg bg-fondo p-3">
              <p className="text-xs text-slate-600">
                Si se sabe por el siniestro, Presentar separa solas las facturas. Poné cómo empieza el número (si son varios, separalos con coma). Las que no coincidan aparecen con las dos opciones.
              </p>
              <ComienzoSiniestro key={`${a.id}-mail`} titulo="Van por mail los siniestros que empiezan con" valor={a.siniestrosPorMail} onCambiar={(v) => onCambiar({ siniestrosPorMail: v })} />
              <ComienzoSiniestro key={`${a.id}-portal`} titulo="Van por plataforma los que empiezan con" valor={a.siniestrosPorPlataforma} onCambiar={(v) => onCambiar({ siniestrosPorPlataforma: v })} />
              <label className="block text-xs font-semibold text-slate-600">
                Si el número viene más largo, el siniestro son los últimos
                <span className="mt-1 flex items-center gap-2">
                  <input
                    key={`${a.id}-largo`}
                    type="number"
                    min={0}
                    max={20}
                    defaultValue={a.largoSiniestro || ''}
                    placeholder="—"
                    onBlur={(e) => {
                      const v = Number(e.target.value) || null
                      if (v !== (Number(a.largoSiniestro) || null)) onCambiar({ largoSiniestro: v })
                    }}
                    className="w-20 rounded-lg border border-slate-200 px-3 py-2 text-right text-sm tabular-nums"
                  />
                  <span className="font-normal text-slate-500">dígitos</span>
                </span>
                <span className="mt-1 block font-normal text-slate-500">
                  Por ejemplo, La Segunda: 0101 2026 000 <b>2950082</b> son 7 dígitos. Vacío: se mira el número tal como está.
                </span>
              </label>
            </div>
          )}
          {a.canal !== 'mail' && (
            <label className="block text-xs font-semibold text-slate-600">
              La plataforma acepta PDF de hasta
              <span className="mt-1 flex items-center gap-2">
                <input
                  key={`${a.id}-peso`}
                  type="number"
                  min={1}
                  max={50}
                  defaultValue={a.pesoMaximoMb || ''}
                  placeholder="10"
                  onBlur={(e) => {
                    const v = Number(e.target.value) || null
                    if (v !== (Number(a.pesoMaximoMb) || null)) onCambiar({ pesoMaximoMb: v })
                  }}
                  className="w-20 rounded-lg border border-slate-200 px-3 py-2 text-right text-sm tabular-nums"
                />
                <span className="font-normal text-slate-500">MB</span>
              </span>
              <span className="mt-1 block font-normal text-slate-500">Al descargar desde Presentar, los PDF más pesados se achican. Vacío: 10 MB.</span>
            </label>
          )}
          </>
          )}
          {ver('enlaces') && (
          <ListaEditable
            titulo="Enlaces a la plataforma"
            valor={a.portalUrl}
            tipo="enlace"
            ejemplo="https://portal.compania.com"
            ayuda="Poné un nombre a cada uno (por ejemplo, Taller y Repuestos)."
            onCambiar={(v) => onCambiar({ portalUrl: v })}
          />
          )}
          {ver('enlaces') && a.canal && a.canal !== 'mail' && (
          <ListaEditable
            titulo="Si el siniestro no está habilitado en la plataforma, avisar a"
            valor={a.mailSiniestros}
            tipo="mail"
            ejemplo="facturacion@plataforma.com"
            ayuda="Desde Presentar → Siniestro no habilitado: les sale el mail y la factura queda en pausa."
            onCambiar={(v) => onCambiar({ mailSiniestros: v })}
          />
          )}
          {ver('email') && (
          <ListaEditable titulo="Mails para presentar" valor={a.email} tipo="mail" ejemplo="facturacion@compania.com" onCambiar={(v) => onCambiar({ email: v })} />
          )}
          {!solo && (
          <>
          <OtrasPlataformas a={a} onCambiar={(v) => onCambiar({ otrasPlataformas: v })} />
          </>
          )}
        </section>
        )}

        <div className="space-y-4">
        {ver('acceso') && (
        <section className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs text-slate-500">
          {!solo && <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Acceso a la plataforma</h3>}
          <AccesoPlataforma a={a} copiar={copiar} copiado={copiado} />
        </section>
        )}
        {ver('reclamos', 'tolerancia') && (
        <section className="space-y-3 rounded-xl border border-slate-200 p-4">
          {!solo && <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Reclamos</h3>}
          {ver('reclamos') && (
          <ListaEditable
            titulo="Mails para reclamar"
            valor={a.emailReclamos}
            tipo="mail"
            ejemplo="cobranzas@compania.com"
            ayuda="Si no hay ninguno, el reclamo va a los de presentar."
            onCambiar={(v) => onCambiar({ emailReclamos: v })}
          />
          )}
          {ver('tolerancia') && (
          <label className="block text-xs font-semibold text-slate-600">
            Tolerancia antes de reclamar
            <span className="mt-1 flex items-center gap-2">
              <input
                key={`${a.id}-tolerancia`}
                type="number"
                min={0}
                max={120}
                defaultValue={a.toleranciaReclamo ?? 0}
                onBlur={(e) => Number(e.target.value) !== (a.toleranciaReclamo ?? 0) && onCambiar({ toleranciaReclamo: Math.max(0, Number(e.target.value) || 0) })}
                className="w-20 rounded-lg border border-slate-200 px-3 py-2 text-right text-sm tabular-nums"
              />
              <span className="font-normal text-slate-500">días después del vencimiento (para las que suelen pagar)</span>
            </span>
          </label>
          )}
        </section>
        )}
        {!solo && (
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{a.pausada ? 'Compañía pausada' : 'Dejar de usar'}</h3>
          <p className="mt-1 text-xs text-slate-600">
            {a.pausada
              ? 'No aparece entre las activas. Al reactivarla vuelve con todos sus datos.'
              : 'Si ya no se trabaja con esta compañía, se pausa: no se borra nada y se puede reactivar cuando haga falta.'}
          </p>
          <button
            type="button"
            onClick={() => onCambiar({ pausada: !a.pausada })}
            className={`mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${a.pausada ? 'bg-marca text-white hover:bg-marca-oscuro' : 'border border-slate-300 bg-white text-slate-700 hover:bg-fondo'}`}
          >
            {a.pausada ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />} {a.pausada ? 'Reactivar' : 'Pausar compañía'}
          </button>
        </section>
        )}
        </div>
        </div>
        <p className="mt-3 text-[11px] text-slate-500">Los cambios se guardan solos y valen para todo el sector.</p>
      </div>
    </div>
  )
}


/** Alta de una compañía nueva: nombre obligatorio; razón social, CUIT y plazo si se tienen a mano. */
function AltaCompania({
  onCrear,
  onCerrar,
  existentes,
}: {
  onCrear: (a: Pick<Aseguradora, 'nombre' | 'razonSocial' | 'cuit' | 'plazoPagoDias'>) => void
  onCerrar: () => void
  existentes: string[]
}) {
  const [nombre, setNombre] = useState('')
  const [razonSocial, setRazonSocial] = useState('')
  const [cuit, setCuit] = useState('')
  const [plazo, setPlazo] = useState(30)
  const repetida = existentes.includes(nombre.trim().toLowerCase())
  const cuitMal = cuit.replace(/\D/g, '').length > 0 && cuit.replace(/\D/g, '').length !== 11
  const campo = 'mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-noche focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/20'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-noche/40 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-alta" onClick={onCerrar}>
      <form
        className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (!nombre.trim() || repetida || cuitMal) return
          onCrear({ nombre: nombre.trim(), razonSocial: razonSocial.trim() || undefined, cuit: cuit.replace(/\D/g, '') || undefined, plazoPagoDias: plazo })
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="titulo-alta" className="text-lg font-extrabold">
            Nueva compañía
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">Después de darla de alta se abre su ficha, para cargar cómo se presenta, los mails y los enlaces.</p>
        <div className="mt-4 space-y-3">
          <label className="block text-xs font-semibold text-slate-600">
            Nombre (como figura en Quiter)
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus required placeholder="Por ejemplo: Seguros del Sur" className={campo} />
            {repetida && <span className="mt-1 block font-semibold text-sem-rojo">Ya hay una compañía con ese nombre (puede estar pausada).</span>}
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Razón social
            <input value={razonSocial} onChange={(e) => setRazonSocial(e.target.value)} className={campo} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-600">
              CUIT
              <input value={cuit} onChange={(e) => setCuit(e.target.value)} inputMode="numeric" placeholder="30-00000000-0" className={campo} />
              {cuitMal && <span className="mt-1 block font-semibold text-sem-rojo">El CUIT tiene 11 números.</span>}
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Plazo de pago
              <select value={plazo} onChange={(e) => setPlazo(Number(e.target.value))} className={campo}>
                <option value={7}>7 días</option>
                <option value={30}>30 días</option>
              </select>
            </label>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-fondo">
            Cancelar
          </button>
          <button type="submit" disabled={!nombre.trim() || repetida || cuitMal} className="rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
            Dar de alta
          </button>
        </div>
      </form>
    </div>
  )
}

/** Cómo empiezan los siniestros de una vía (se guarda al salir del campo). */
/**
 * Otras compañías (fichas de esta lista) por las que también se presenta y se reclama, por ejemplo
 * Iutrace para Allianz. Se elige en Revisar, factura por factura; los mails y el enlace salen de su ficha.
 */
function OtrasPlataformas({ a, onCambiar }: { a: Aseguradora; onCambiar: (v: string) => void }) {
  const { datos } = useApp()
  const todas = datos?.aseguradoras ?? []
  const ids = separarLista(a.otrasPlataformas)
  const elegidas = ids.map((id) => todas.find((x) => x.id === id)).filter((x): x is Aseguradora => !!x)
  const opciones = todas.filter((x) => x.id !== a.id && !x.pausada && !ids.includes(x.id)).sort((x, y) => x.nombre.localeCompare(y.nombre))
  return (
    <div className="text-xs font-semibold text-slate-600">
      Otras plataformas
      <p className="font-normal text-slate-500">Se elige en Revisar, factura por factura. Se presenta y se reclama con los datos de su ficha.</p>
      {elegidas.length > 0 && (
        <ul className="mt-1 space-y-1">
          {elegidas.map((x) => (
            <li key={x.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-fondo px-2.5 py-1.5 text-sm font-normal text-noche">
              <span className="min-w-0 flex-1 truncate">{x.nombre}</span>
              <button
                type="button"
                onClick={() => onCambiar(unirLista(ids.filter((id) => id !== x.id)))}
                aria-label={`Quitar ${x.nombre}`}
                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white hover:text-sem-rojo"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <select
        value=""
        onChange={(e) => e.target.value && onCambiar(unirLista([...ids, e.target.value]))}
        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-noche"
        aria-label="Agregar otra plataforma"
      >
        <option value="">Agregar…</option>
        {opciones.map((x) => (
          <option key={x.id} value={x.id}>{x.nombre}</option>
        ))}
      </select>
    </div>
  )
}

function ComienzoSiniestro({ titulo, valor, onCambiar }: { titulo: string; valor: string | undefined; onCambiar: (v: string) => void }) {
  const [texto, setTexto] = useState(valor ?? '')
  const guardar = () => {
    const limpio = prefijos(texto).join(', ')
    setTexto(limpio)
    if (limpio !== (valor ?? '')) onCambiar(limpio)
  }
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {titulo}
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={guardar}
        onKeyDown={(e) => e.key === 'Enter' && guardar()}
        placeholder="Ej.: 2"
        inputMode="numeric"
        className="mt-1 block w-40 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm font-normal"
      />
    </label>
  )
}
