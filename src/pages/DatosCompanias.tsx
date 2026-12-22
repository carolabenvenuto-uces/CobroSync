import { copiarTexto } from '../lib/copiar'
import { useState, type ReactNode } from 'react'
import { Check, Copy, Eye, EyeOff, X } from 'lucide-react'
import { BadgeCanal, CeldaQueAbre, CeldaQuieta, EnlacesPlataforma, TextoAcceso, TITULO_DATO, textoCanal, type DatoCompania } from '../components/BadgeCanal'
import { ListaEditable } from '../components/ListaEditable'
import { EncabezadoPagina } from '../components/ui/Card'
import { Tabla, type Columna } from '../components/ui/Tabla'
import { useApp } from '../context/AppContext'
import { NOMBRE_VIA } from '../domain/canal'
import type { Aseguradora } from '../domain/tipos'
import { enOrden } from '../lib/enOrden'
import { separarLista } from '../lib/listas'
import { guardarAccesosEnGoogle, guardarContactosEnGoogle } from '../services/google'

/**
 * Compañías (Cobranzas): los datos de contacto de cada compañía para el trabajo de todos los días.
 * Cualquiera de Cobranzas cambia los mails, los enlaces y el acceso a la plataforma (por ejemplo,
 * una contraseña vencida); el resto de la ficha, solo la administradora en Ajustes → Compañías.
 */
export default function DatosCompanias() {
  const { datos } = useApp()
  const [abierta, setAbierta] = useState<string | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)
  const copiar = async (texto: string) => {
    try {
      if (!(await copiarTexto(texto))) throw new Error('No se pudo copiar')
      setCopiado(texto)
      window.setTimeout(() => setCopiado(null), 1500)
    } catch {
      // sin portapapeles: queda a la vista para copiarlo a mano
    }
  }
  const lista = (datos?.aseguradoras ?? []).filter((a) => !a.pausada)
  const ficha = lista.find((a) => a.id === abierta)
  const [solo, setSolo] = useState<DatoCompania | undefined>()
  const abrir = (a: Aseguradora, d?: DatoCompania) => {
    setSolo(d)
    setAbierta(a.id)
  }
  const celda = (a: Aseguradora, d: DatoCompania, contenido: ReactNode) => <CeldaQueAbre onAbrir={() => abrir(a, d)}>{contenido}</CeldaQueAbre>
  const correos = (texto: string | undefined) => {
    const l = separarLista(texto)
    return l.length ? (
      <span className="block max-w-64 truncate text-xs text-slate-700" title={l.join(', ')}>
        {l.join(', ')}
      </span>
    ) : (
      <span className="text-xs text-slate-400">—</span>
    )
  }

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
      celda: (a) => <CeldaQuieta><BadgeCanal a={a} /></CeldaQuieta>,
    },
    {
      clave: 'plataformas', movil: 'ancha',
      titulo: 'Plataformas',
      celda: (a) => celda(a, 'enlaces', <EnlacesPlataforma a={a} />),
    },
    {
      clave: 'acceso',
      titulo: 'Acceso',
      filtro: (a) => (a.usuarioPlataforma || a.clavePlataforma ? 'Cargado' : 'Sin cargar'),
      celda: (a) => celda(a, 'acceso', <TextoAcceso a={a} />),
    },
    { clave: 'email', titulo: 'Mails para presentar', celda: (a) => celda(a, 'email', correos(a.email)) },
    { clave: 'reclamos', titulo: 'Mails para reclamos', celda: (a) => celda(a, 'reclamos', correos(a.emailReclamos)) },
  ]

  return (
    <>
      <EncabezadoPagina titulo="Compañías" subtitulo="Mails, plataformas y acceso. Tocá una compañía para cambiar sus datos." />
      <Tabla
        id="datos-companias"
        filas={lista}
        columnas={columnas}
        clave={(a) => a.id}
        onFila={(a) => abrir(a)}
        buscar={(a) => [a.nombre, a.razonSocial ?? '', a.email, a.emailReclamos ?? '', a.portalUrl ?? ''].join(' ')}
        textoBusqueda="Buscar por nombre, razón social o mail"
        ordenInicial={{ clave: 'nombre', dir: 'asc' }}
        resumen={(l) => (
          <>
            <strong>{l.length}</strong> compañías
          </>
        )}
      />
      {ficha && <FichaCompania key={`${ficha.id}-${solo ?? 'todo'}`} solo={solo} a={ficha} copiar={copiar} copiado={copiado} onCerrar={() => setAbierta(null)} />}
    </>
  )
}

function FichaCompania({
  a,
  copiar,
  copiado,
  onCerrar,
  solo: soloInicial,
}: {
  a: Aseguradora
  copiar: (t: string) => Promise<void>
  copiado: string | null
  onCerrar: () => void
  /** abre solo ese dato (desde una celda de la tabla) */
  solo?: DatoCompania
}) {
  const [solo, setSolo] = useState<DatoCompania | undefined>(soloInicial)
  const ver = (...d: DatoCompania[]) => !solo || d.includes(solo)
  const { fuente, cambiarAseguradora } = useApp()
  const [error, setError] = useState('')

  async function guardar(campos: { email?: string; emailReclamos?: string; portalUrl?: string; mailSiniestros?: string }) {
    setError('')
    // Se ve enseguida; el guardado sale después, en orden, sin pisar lo que se cargó mientras tanto
    cambiarAseguradora(a.id, campos)
    try {
      if (fuente.tipo === 'google') await enOrden(() => guardarContactosEnGoogle(a.id, campos))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-noche/30 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-datos-compania" onClick={onCerrar}>
      <div className={`max-h-[90vh] w-full ${solo ? 'max-w-2xl' : 'max-w-4xl'} overflow-y-auto rounded-2xl bg-white p-6 text-xs text-slate-500 shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-datos-compania" className="text-lg font-extrabold text-noche">
              {a.nombre}
            </h2>
            <p>
              {solo ? (
                <>
                  {TITULO_DATO[solo]} ·{' '}
                  <button type="button" onClick={() => setSolo(undefined)} className="font-semibold text-marca hover:underline">
                    Ver toda la ficha
                  </button>
                </>
              ) : (
              [a.razonSocial, a.cuit && `CUIT ${a.cuit}`, a.presentaSucursal ? 'La presenta la sucursal' : `Se presenta ${NOMBRE_VIA[a.canal ?? 'mail'].toLowerCase()}`, a.plazoPagoDias ? `paga a ${a.plazoPagoDias} días` : null]
                .filter(Boolean)
                .join(' · ')
              )}
            </p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className={`mt-5 grid items-start gap-4 ${solo ? 'grid-cols-1' : 'md:grid-cols-2'}`}>
          {ver('enlaces', 'acceso') && (
          <section className="space-y-3 rounded-xl border border-slate-200 p-4">
            {!solo && <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Plataforma</h3>}
            {ver('enlaces') && (
            <ListaEditable
              titulo="Enlaces"
              valor={a.portalUrl}
              tipo="enlace"
              ejemplo="https://portal.compania.com"
              ayuda="Poné un nombre a cada uno (por ejemplo, Taller y Repuestos)."
              onCambiar={(v) => void guardar({ portalUrl: v })}
            />
            )}
            {ver('acceso') && <AccesoPlataforma a={a} copiar={copiar} copiado={copiado} />}
          </section>
          )}
          {ver('email', 'reclamos') && (
          <section className="space-y-3 rounded-xl border border-slate-200 p-4">
            {!solo && <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Mails</h3>}
            {ver('email') && (
            <ListaEditable titulo="Para presentar" valor={a.email} tipo="mail" ejemplo="facturacion@compania.com" onCambiar={(v) => void guardar({ email: v })} />
            )}
            {ver('reclamos') && (
            <ListaEditable
              titulo="Para reclamos"
              valor={a.emailReclamos}
              tipo="mail"
              ejemplo="cobranzas@compania.com"
              ayuda="Si no hay ninguno, el reclamo va a los de presentar."
              onCambiar={(v) => void guardar({ emailReclamos: v })}
            />
            )}
            {ver('email') && a.canal && a.canal !== 'mail' && (
              <ListaEditable
                titulo="Si el siniestro no está habilitado en la plataforma, avisar a"
                valor={a.mailSiniestros}
                tipo="mail"
                ejemplo="facturacion@plataforma.com"
                ayuda="Desde Presentar → Siniestro no habilitado: les sale el mail y la factura queda en pausa."
                onCambiar={(v) => void guardar({ mailSiniestros: v })}
              />
            )}
          </section>
          )}
        </div>
        {error && <p className="mt-3 font-semibold text-red-800">{error}</p>}
        <p className="mt-3 text-[11px] text-slate-500">Los cambios se guardan solos. El resto de la ficha lo cambia la administradora.</p>
      </div>
    </div>
  )
}

export interface AccesoCompania {
  nombre: string
  usuario: string
  clave: string
}

/** Todos los accesos de una compañía: el principal y los otros (por ejemplo, Facturas y Retenciones). */
export function accesosDe(a: Aseguradora): AccesoCompania[] {
  const lista: AccesoCompania[] = []
  if (a.usuarioPlataforma || a.clavePlataforma) lista.push({ nombre: a.nombreAcceso ?? '', usuario: a.usuarioPlataforma ?? '', clave: a.clavePlataforma ?? '' })
  try {
    const otros = JSON.parse(a.otrosAccesos || '[]') as AccesoCompania[]
    if (Array.isArray(otros)) otros.forEach((x) => lista.push({ nombre: String(x.nombre ?? ''), usuario: String(x.usuario ?? ''), clave: String(x.clave ?? '') }))
  } catch {
    /* sin otros accesos */
  }
  return lista
}

/**
 * Usuarios y contraseñas de la plataforma (las cuentas que comparte el sector): una compañía puede tener
 * varios, cada uno con su nombre (por ejemplo, "Facturas" para cargar y "Retenciones" para consultar).
 * Se ven, se copian y se cargan acá mismo. Solo le llegan a Cobranzas.
 */
export function AccesoPlataforma({ a, copiar, copiado }: { a: Aseguradora; copiar: (t: string) => Promise<void>; copiado: string | null }) {
  const { fuente, cambiarAseguradora } = useApp()
  const accesos = accesosDe(a)
  // qué renglón se está editando (accesos.length = uno nuevo)
  const [editando, setEditando] = useState<number | null>(null)
  const [visibles, setVisibles] = useState<Set<number>>(new Set())
  const [borrador, setBorrador] = useState<AccesoCompania>({ nombre: '', usuario: '', clave: '' })
  const [estado, setEstado] = useState<string | null>(null)

  async function guardarLista(lista: AccesoCompania[]) {
    setEstado('Guardando…')
    try {
      const limpios = lista.filter((x) => x.usuario.trim() || x.clave)
      const r =
        fuente.tipo === 'google'
          ? await enOrden(() => guardarAccesosEnGoogle(a.id, limpios))
          : {
              usuarioPlataforma: limpios[0]?.usuario.trim() ?? '',
              clavePlataforma: limpios[0]?.clave ?? '',
              nombreAcceso: limpios[0]?.nombre.trim() ?? '',
              otrosAccesos: limpios.length > 1 ? JSON.stringify(limpios.slice(1)) : '',
            }
      cambiarAseguradora(a.id, r)
      setEditando(null)
      setEstado(null)
    } catch (e) {
      setEstado(e instanceof Error ? e.message : String(e))
    }
  }
  const empezar = (i: number) => {
    setBorrador(accesos[i] ?? { nombre: accesos.length ? '' : 'Facturas', usuario: '', clave: '' })
    setEditando(i)
  }
  const guardar = () => {
    const lista = [...accesos]
    lista[editando!] = borrador
    void guardarLista(lista)
  }
  const sacar = (i: number) => void guardarLista(accesos.filter((_, j) => j !== i))

  const botonCopiar = (texto: string, titulo: string) => (
    <button type="button" onClick={() => void copiar(texto)} className="rounded-full p-0.5 text-slate-400 hover:bg-fondo hover:text-marca" title={titulo}>
      {copiado === texto ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )
  const campo = 'w-40 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-noche'
  const formulario = (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-fondo p-2">
      <input value={borrador.nombre} onChange={(e) => setBorrador({ ...borrador, nombre: e.target.value })} placeholder="Para qué (Facturas, Retenciones)" autoComplete="off" className={campo} aria-label="Para qué es este acceso" />
      <input value={borrador.usuario} onChange={(e) => setBorrador({ ...borrador, usuario: e.target.value })} placeholder="Usuario" autoComplete="off" className={campo} aria-label="Usuario de la plataforma" />
      <input value={borrador.clave} onChange={(e) => setBorrador({ ...borrador, clave: e.target.value })} placeholder="Contraseña" autoComplete="off" className={campo} aria-label="Contraseña de la plataforma" />
      <button type="button" onClick={guardar} disabled={!borrador.usuario.trim() && !borrador.clave} className="rounded-md bg-marca px-2.5 py-1 font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
        Guardar
      </button>
      <button type="button" onClick={() => setEditando(null)} className="rounded-md px-2 py-1 font-semibold text-slate-500 hover:text-noche">
        Cancelar
      </button>
    </div>
  )

  return (
    <div className="space-y-1.5">
      {accesos.map((x, i) =>
        editando === i ? (
          <div key={i}>{formulario}</div>
        ) : (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            <span className="w-28 shrink-0 truncate font-semibold text-slate-600" title={x.nombre || 'Acceso'}>
              {x.nombre || 'Acceso'}
            </span>
            {x.usuario && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1">
                <span className="text-slate-500">Usuario</span> <span className="font-semibold text-noche">{x.usuario}</span>
                {botonCopiar(x.usuario, 'Copiar el usuario')}
              </span>
            )}
            {x.clave && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1">
                <span className="text-slate-500">Contraseña</span> <span className="font-mono font-semibold text-noche">{visibles.has(i) ? x.clave : '••••••'}</span>
                <button
                  type="button"
                  onClick={() => setVisibles((v) => { const n = new Set(v); if (n.has(i)) n.delete(i); else n.add(i); return n })}
                  className="rounded-full p-0.5 text-slate-400 hover:bg-fondo hover:text-marca"
                  title={visibles.has(i) ? 'Ocultar' : 'Ver'}
                >
                  {visibles.has(i) ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
                {botonCopiar(x.clave, 'Copiar la contraseña')}
              </span>
            )}
            <button type="button" onClick={() => empezar(i)} className="text-[11px] text-slate-400 hover:text-marca hover:underline">
              Cambiar
            </button>
            <button type="button" onClick={() => sacar(i)} className="text-[11px] text-slate-400 hover:text-red-700 hover:underline">
              Sacar
            </button>
          </div>
        ),
      )}
      {editando === accesos.length ? (
        formulario
      ) : (
        <button type="button" onClick={() => empezar(accesos.length)} className="font-semibold text-marca hover:underline">
          {accesos.length ? '+ Otro acceso (por ejemplo, para retenciones)' : 'Cargar usuario y contraseña'}
        </button>
      )}
      {estado && <span className="block text-slate-500">{estado}</span>}
    </div>
  )
}
