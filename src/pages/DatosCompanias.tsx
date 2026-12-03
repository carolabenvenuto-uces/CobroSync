import { useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, Eye, EyeOff, Pencil, Search } from 'lucide-react'
import { ListaEditable } from '../components/ListaEditable'
import { EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { useApp } from '../context/AppContext'
import { NOMBRE_VIA } from '../domain/canal'
import type { Aseguradora } from '../domain/tipos'
import { completarEnlace, separarLista } from '../lib/listas'
import { guardarAccesoEnGoogle, guardarContactosEnGoogle } from '../services/google'

/**
 * Compañías (Cobranzas): los datos de contacto de cada compañía para el trabajo de todos los días.
 * Cualquiera de Cobranzas cambia los mails, los enlaces y el acceso a la plataforma (por ejemplo,
 * una contraseña vencida); el resto de la ficha, solo la administradora en Ajustes → Compañías.
 */
export default function DatosCompanias() {
  const { datos } = useApp()
  const [buscar, setBuscar] = useState('')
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
  const t = buscar.trim().toLowerCase()
  const lista = (datos?.aseguradoras ?? [])
    .filter((a) => !a.pausada)
    .filter((a) => !t || a.nombre.toLowerCase().includes(t) || (a.razonSocial ?? '').toLowerCase().includes(t))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
  return (
    <>
      <EncabezadoPagina
        titulo="Compañías"
        subtitulo="Mails, enlaces y acceso a la plataforma"
        acciones={
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar compañía" className={`${claseSelect} w-56 pl-8`} />
          </label>
        }
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {lista.map((a) => (
          <FichaCompania key={a.id} a={a} copiar={copiar} copiado={copiado} />
        ))}
        {lista.length === 0 && <p className="text-sm text-slate-500">No hay compañías con ese nombre.</p>}
      </div>
    </>
  )
}

function FichaCompania({ a, copiar, copiado }: { a: Aseguradora; copiar: (t: string) => Promise<void>; copiado: string | null }) {
  const { fuente, datos, actualizarAseguradoras } = useApp()
  const [editando, setEditando] = useState(false)
  const [error, setError] = useState('')
  const enlaces = separarLista(a.portalUrl)
  const mails = separarLista(a.email)
  const reclamos = separarLista(a.emailReclamos)

  async function guardar(campos: { email?: string; emailReclamos?: string; portalUrl?: string }) {
    setError('')
    try {
      const r = fuente.tipo === 'google' ? await guardarContactosEnGoogle(a.id, campos) : campos
      actualizarAseguradoras((datos?.aseguradoras ?? []).map((x) => (x.id === a.id ? { ...x, ...r } : x)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const chip = (m: string) => (
    <span key={m} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1">
      <a href={`mailto:${m}`} className="text-noche hover:underline">
        {m}
      </a>
      <button type="button" onClick={() => void copiar(m)} className="rounded-full p-0.5 text-slate-400 hover:bg-fondo hover:text-marca" title="Copiar">
        {copiado === m ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  )
  const renglon = (titulo: string, contenido: ReactNode) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-28 shrink-0 font-semibold text-slate-600">{titulo}</span>
      {contenido}
    </div>
  )

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-noche">{a.nombre}</h2>
          <p>
            {[a.razonSocial, a.cuit && `CUIT ${a.cuit}`, a.presentaSucursal ? 'La presenta la sucursal' : `Se presenta ${NOMBRE_VIA[a.canal ?? 'mail'].toLowerCase()}`, a.plazoPagoDias ? `paga a ${a.plazoPagoDias} días` : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {!editando && (
          <button type="button" onClick={() => setEditando(true)} className="inline-flex shrink-0 items-center gap-1 font-semibold text-marca hover:underline">
            <Pencil className="h-3.5 w-3.5" /> Cambiar mails y enlaces
          </button>
        )}
      </div>
      {editando ? (
        <div className="space-y-3">
          <ListaEditable titulo="Enlaces a la plataforma" valor={a.portalUrl} tipo="enlace" ejemplo="https://portal.compania.com" onCambiar={(v) => void guardar({ portalUrl: v })} />
          <ListaEditable titulo="Mails para presentar" valor={a.email} tipo="mail" ejemplo="facturacion@compania.com" onCambiar={(v) => void guardar({ email: v })} />
          <ListaEditable titulo="Mails para reclamos" valor={a.emailReclamos} tipo="mail" ejemplo="cobranzas@compania.com" onCambiar={(v) => void guardar({ emailReclamos: v })} />
          {error && <p className="font-semibold text-red-800">{error}</p>}
          <button type="button" onClick={() => setEditando(false)} className="rounded-md bg-marca px-2.5 py-1 font-semibold text-white hover:bg-marca-oscuro">
            Listo
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          {renglon(
            'Plataforma',
            enlaces.length ? (
              enlaces.map((url, i) => (
                <a
                  key={url}
                  href={completarEnlace(url)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-marca/30 bg-marca/5 px-2 py-0.5 font-semibold text-marca hover:bg-marca/10"
                >
                  {enlaces.length > 1 ? `Plataforma ${i + 1}` : 'Abrir'} <ExternalLink className="h-3 w-3" />
                </a>
              ))
            ) : (
              <span>Sin cargar</span>
            ),
          )}
          <AccesoPlataforma a={a} copiar={copiar} copiado={copiado} />
          {renglon('Para presentar', mails.length ? mails.map(chip) : <span>Sin cargar</span>)}
          {renglon('Para reclamos', reclamos.length ? reclamos.map(chip) : <span>Sin cargar</span>)}
        </div>
      )}
    </section>
  )
}

/**
 * Usuario y contraseña de la plataforma (las cuentas que comparte el sector): se ven, se copian y se
 * cargan acá mismo. Solo le llegan a Cobranzas; las sucursales y gerencia no los reciben.
 */
function AccesoPlataforma({ a, copiar, copiado }: { a: Aseguradora; copiar: (t: string) => Promise<void>; copiado: string | null }) {
  const { fuente, datos, actualizarAseguradoras } = useApp()
  const [editando, setEditando] = useState(false)
  const [ver, setVer] = useState(false)
  const [usuario, setUsuario] = useState(a.usuarioPlataforma ?? '')
  const [clave, setClave] = useState(a.clavePlataforma ?? '')
  const [estado, setEstado] = useState<string | null>(null)
  const tiene = !!(a.usuarioPlataforma || a.clavePlataforma)

  async function guardar() {
    setEstado('Guardando…')
    try {
      const r = fuente.tipo === 'google' ? await guardarAccesoEnGoogle(a.id, usuario, clave) : { usuarioPlataforma: usuario.trim(), clavePlataforma: clave }
      actualizarAseguradoras((datos?.aseguradoras ?? []).map((x) => (x.id === a.id ? { ...x, ...r } : x)))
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
