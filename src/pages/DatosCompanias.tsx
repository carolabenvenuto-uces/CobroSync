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
import { guardarAccesoEnGoogle, guardarContactosEnGoogle } from '../services/google'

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
      await navigator.clipboard.writeText(texto)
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

/**
 * Usuario y contraseña de la plataforma (las cuentas que comparte el sector): se ven, se copian y se
 * cargan acá mismo. Solo le llegan a Cobranzas; las sucursales y gerencia no los reciben.
 */
export function AccesoPlataforma({ a, copiar, copiado }: { a: Aseguradora; copiar: (t: string) => Promise<void>; copiado: string | null }) {
  const { fuente, cambiarAseguradora } = useApp()
  const [editando, setEditando] = useState(false)
  const [ver, setVer] = useState(false)
  const [usuario, setUsuario] = useState(a.usuarioPlataforma ?? '')
  const [clave, setClave] = useState(a.clavePlataforma ?? '')
  const [estado, setEstado] = useState<string | null>(null)
  const tiene = !!(a.usuarioPlataforma || a.clavePlataforma)

  async function guardar() {
    setEstado('Guardando…')
    try {
      const r = fuente.tipo === 'google' ? await enOrden(() => guardarAccesoEnGoogle(a.id, usuario, clave)) : { usuarioPlataforma: usuario.trim(), clavePlataforma: clave }
      cambiarAseguradora(a.id, r)
      setEditando(false)
      setEstado(null)
    } catch (e) {
      setEstado(e instanceof Error ? e.message : String(e))
    }
  }

  const botonCopiar = (texto: string, titulo: string) => (
    <button type="button" onClick={() => void copiar(texto)} className="rounded-full p-0.5 text-slate-400 hover:bg-fondo hover:text-marca" title={titulo}>
      {copiado === texto ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )

  if (editando) {
    const campo = 'w-44 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-noche'
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-28 shrink-0 font-semibold text-slate-600">Acceso</span>
        <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="Usuario" autoComplete="off" className={campo} aria-label="Usuario de la plataforma" />
        <input value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Contraseña" autoComplete="off" className={campo} aria-label="Contraseña de la plataforma" />
        <button type="button" onClick={() => void guardar()} className="rounded-md bg-marca px-2.5 py-1 font-semibold text-white hover:bg-marca-oscuro">
          Guardar
        </button>
        <button type="button" onClick={() => setEditando(false)} className="rounded-md px-2 py-1 font-semibold text-slate-500 hover:text-noche">
          Cancelar
        </button>
        {estado && <span className="text-slate-500">{estado}</span>}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-28 shrink-0 font-semibold text-slate-600">Acceso</span>
      {tiene ? (
        <>
          {a.usuarioPlataforma && (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1">
              <span className="text-slate-500">Usuario</span> <span className="font-semibold text-noche">{a.usuarioPlataforma}</span>
              {botonCopiar(a.usuarioPlataforma, 'Copiar el usuario')}
            </span>
          )}
          {a.clavePlataforma && (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1">
              <span className="text-slate-500">Contraseña</span> <span className="font-mono font-semibold text-noche">{ver ? a.clavePlataforma : '••••••'}</span>
              <button type="button" onClick={() => setVer(!ver)} className="rounded-full p-0.5 text-slate-400 hover:bg-fondo hover:text-marca" title={ver ? 'Ocultar' : 'Ver'}>
                {ver ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              {botonCopiar(a.clavePlataforma, 'Copiar la contraseña')}
            </span>
          )}
          <button type="button" onClick={() => setEditando(true)} className="text-[11px] text-slate-400 hover:text-marca hover:underline">
            Cambiar
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setEditando(true)} className="font-semibold text-marca hover:underline">
          Cargar usuario y contraseña
        </button>
      )}
    </div>
  )
}
