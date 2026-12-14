import { useState } from 'react'
import { Send, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { armarMailReclamo } from '../domain/mailReclamo'
import type { Aseguradora, Comprobante } from '../domain/tipos'
import { separarLista, unirLista } from '../lib/listas'
import { enviarReclamoEnGoogle } from '../services/google'
import { ListaEditable } from './ListaEditable'
import { claseSelect } from './ui/Estados'

// La plataforma que se escribió la última vez para cada compañía (ORION, UTRACE): se propone la próxima
const clavePlataforma = (clave: string) => `cobrosync-reclamo-plataforma-${clave}`
function plataformaGuardada(clave: string): string {
  try {
    return localStorage.getItem(clavePlataforma(clave)) ?? ''
  } catch {
    return ''
  }
}

/**
 * Reclamo de pago por mail a una compañía (o a su otra plataforma): un mail con la tabla de las
 * facturas elegidas, como el que se armaba a mano. Al mandarlo, queda el reclamo en cada factura.
 */
export function EnviarReclamo({
  facturas,
  clave,
  compania,
  contacto,
  plataformaOtra,
  onListo,
  onCerrar,
}: {
  facturas: Comprobante[]
  clave: string
  compania: Aseguradora | undefined
  contacto: Aseguradora | undefined
  plataformaOtra: Aseguradora | undefined
  onListo: (texto: string) => void
  onCerrar: () => void
}) {
  const { datos, fuente, refrescarComprobantes } = useApp()
  const [para, setPara] = useState(() => unirLista(separarLista(contacto?.emailReclamos || contacto?.email)))
  const [cc, setCc] = useState('')
  const [plataforma, setPlataforma] = useState(() => plataformaGuardada(clave) || plataformaOtra?.nombre.toUpperCase() || '')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const mail = armarMailReclamo(datos?.meta.plantillaReclamo, facturas, compania, contacto, plataforma)
  const conGoogle = fuente.tipo === 'google'

  async function enviar() {
    setEnviando(true)
    setError('')
    try {
      const r = await enviarReclamoEnGoogle(
        facturas.map((c) => c.id),
        { para, cc, ...mail },
      )
      refrescarComprobantes(r.comprobantes)
      try {
        localStorage.setItem(clavePlataforma(clave), plataforma.trim())
      } catch {
        /* sin almacenamiento: no pasa nada */
      }
      onListo(`Reclamo enviado a ${r.para} con ${facturas.length} ${facturas.length === 1 ? 'factura' : 'facturas'}. Quedó registrado en cada una.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setEnviando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-noche/40 p-4" onClick={() => !enviando && onCerrar()}>
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold">Enviar reclamo · {plataformaOtra ? `${compania?.nombre} por ${plataformaOtra.nombre}` : compania?.nombre}</h2>
            <p className="text-sm text-slate-600">Un mail con las {facturas.length} facturas en una tabla. Al enviarlo, queda el reclamo registrado en cada una.</p>
          </div>
          <button type="button" disabled={enviando} onClick={onCerrar} className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo hover:text-noche" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[18rem_1fr]">
          <div className="space-y-4">
            <ListaEditable titulo="Para" valor={para} tipo="mail" ejemplo="cobranzas@compania.com" ayuda="Los de reclamos de la ficha. Lo que cambies acá es solo para este mail." onCambiar={setPara} />
            <ListaEditable titulo="Con copia a" valor={cc} tipo="mail" ejemplo="nombre@svaauto.com.ar" onCambiar={setCc} />
            <label className="block text-xs font-semibold text-slate-600">
              Plataforma
              <input value={plataforma} onChange={(e) => setPlataforma(e.target.value)} placeholder="ORION" className={`${claseSelect} mt-1 block w-full`} />
              <span className="mt-1 block font-normal text-slate-500">Va en el asunto y en Observaciones. Queda para la próxima.</span>
            </label>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Asunto</div>
            <div className="mb-3 font-semibold">{mail.asunto}</div>
            {/* Todo lo que va en el mail ya viene escapado (armarMailReclamo) */}
            <div className="overflow-x-auto text-sm" dangerouslySetInnerHTML={{ __html: mail.html }} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-5 py-3">
          {error && <span className="mr-auto text-sm text-red-800">{error}</span>}
          {!conGoogle && <span className="mr-auto text-sm text-slate-500">En la versión de prueba no se mandan mails.</span>}
          <button type="button" disabled={enviando} onClick={onCerrar} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-fondo">
            Cancelar
          </button>
          <button
            type="button"
            disabled={enviando || !conGoogle || !separarLista(para).length || !facturas.length}
            onClick={() => void enviar()}
            className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> {enviando ? 'Enviando…' : `Enviar reclamo (${facturas.length})`}
          </button>
        </div>
      </div>
    </div>
  )
}
