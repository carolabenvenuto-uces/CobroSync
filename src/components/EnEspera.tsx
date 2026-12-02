import { useState } from 'react'
import { ChevronDown, ChevronUp, Clock, Pencil, Trash2 } from 'lucide-react'
import { claseSelect } from './ui/Estados'
import { useApp } from '../context/AppContext'
import { DIAS_ESPERA_REVISAR } from '../domain/espera'
import type { DocumentoEnEspera, Sucursal } from '../domain/tipos'
import { diffDias } from '../lib/fechas'
import { formatoFecha } from '../lib/formato'

const NOMBRE_TIPO: Record<DocumentoEnEspera['tipo'], string> = { factura: 'Factura', orden: 'Orden firmada', documentacion: 'Factura y orden', nc: 'Nota de crédito' }

/** Cobranzas corrige un número mal tipeado: el PDF se une a su factura si ya está cargada. */
function CorregirNumero({ e, onListo }: { e: DocumentoEnEspera; onListo: () => void }) {
  const { corregirEspera } = useApp()
  const [texto, setTexto] = useState(`${e.puntoVenta}-${e.numero}`)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  async function guardar() {
    const m = texto.trim().match(/^0*(\d{1,5})\s*[-\s._/]\s*0*(\d{1,8})$/)
    if (!m) {
      setError('Escribí el número completo, por ejemplo 21-20946.')
      return
    }
    setGuardando(true)
    setError('')
    try {
      await corregirEspera(e.id, Number(m[1]), Number(m[2]))
      onListo()
    } catch (err) {
      setError((err as Error).message)
      setGuardando(false)
    }
  }
  return (
    <span className="flex w-full flex-wrap items-center gap-2">
      <input
        autoFocus
        value={texto}
        onChange={(x) => setTexto(x.target.value)}
        onKeyDown={(x) => {
          if (x.key === 'Enter') void guardar()
          if (x.key === 'Escape') onListo()
        }}
        className={`${claseSelect} w-36`}
        aria-label="Número correcto"
      />
      <button type="button" disabled={guardando} onClick={() => void guardar()} className="rounded-md bg-marca px-2.5 py-1 text-xs font-semibold text-white hover:bg-marca-oscuro disabled:opacity-50">
        {guardando ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" onClick={onListo} className="text-xs font-semibold text-slate-500 hover:text-slate-700">
        Cancelar
      </button>
      {error && <span className="text-xs font-semibold text-red-800">{error}</span>}
    </span>
  )
}

function Lista({ lista, conSucursal, corrige = false }: { lista: DocumentoEnEspera[]; conSucursal: boolean; corrige?: boolean }) {
  const { hoy, descartarEspera } = useApp()
  const [quitando, setQuitando] = useState<string | null>(null)
  const [corrigiendo, setCorrigiendo] = useState<string | null>(null)
  return (
    <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
      {[...lista]
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .map((e) => {
          const dias = diffDias(e.fecha, hoy)
          const revisar = dias > DIAS_ESPERA_REVISAR
          return (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span>
                <span className="font-semibold">
                  {e.puntoVenta}-{e.numero}
                </span>
                <span className="ml-2 text-xs text-slate-500">
                  {NOMBRE_TIPO[e.tipo]}
                  {e.siniestro ? ` · Siniestro ${e.siniestro}` : ''}
                  {conSucursal ? ` · ${e.sucursal}` : ''} · {formatoFecha(e.fecha)}
                </span>
                {revisar && (
                  <span className="ml-2 text-xs font-semibold text-red-800">
                    {dias} días sin factura: revisar el número
                  </span>
                )}
              </span>
              {corrigiendo === e.id ? (
                <CorregirNumero e={e} onListo={() => setCorrigiendo(null)} />
              ) : (
              <span className="flex items-center gap-3 text-xs">
                {corrige && (
                  <button type="button" onClick={() => setCorrigiendo(e.id)} className="inline-flex items-center gap-1 font-semibold text-marca hover:underline">
                    <Pencil className="h-3.5 w-3.5" /> Corregir número
                  </button>
                )}
                {e.url && (
                  <a href={e.url} target="_blank" rel="noreferrer" className="font-semibold text-marca hover:underline">
                    Ver PDF
                  </a>
                )}
                <button
                  type="button"
                  disabled={quitando === e.id}
                  onClick={async () => {
                    setQuitando(e.id)
                    try {
                      await descartarEspera(e.id)
                    } finally {
                      setQuitando(null)
                    }
                  }}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-sem-rojo disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Quitar
                </button>
              </span>
              )}
            </li>
          )
        })}
    </ul>
  )
}

/**
 * Cobranzas: PDF que las sucursales subieron de facturas todavía no cargadas. Se unen solos al
 * cargar el Excel de Quiter; los que llevan varios días sin su factura suelen tener el número mal tipeado.
 */
export function EnEsperaAuditoria() {
  const { datos, hoy } = useApp()
  const [abierta, setAbierta] = useState(false)
  const lista = (datos?.enEspera ?? []).filter((e) => !e.asociado)
  if (!lista.length) return null
  const viejos = lista.filter((e) => diffDias(e.fecha, hoy) > DIAS_ESPERA_REVISAR).length
  return (
    <div className={`mb-4 rounded-lg border px-4 py-3 ${viejos ? 'border-sem-rojo/30 bg-sem-rojo/5' : 'border-slate-200 bg-white'}`}>
      <button type="button" onClick={() => setAbierta((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left text-sm">
        <span className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-marca" />
          <strong>{lista.length} PDF en espera</strong>
          <span className="text-slate-600">de facturas que todavía no están en Quiter: se unen solos al cargarlo</span>
          {viejos > 0 && <span className="font-semibold text-red-800">· {viejos} para revisar</span>}
        </span>
        {abierta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {abierta && <Lista lista={lista} conSucursal corrige />}
    </div>
  )
}

/** De qué sucursal es un PDF en espera: por su punto de venta (y, si no se encuentra, por quién lo subió). */
export function sucursalDeEspera(e: DocumentoEnEspera, sucursales: Sucursal[]): string {
  const porPv = sucursales.find((s) => (s.puntosVenta?.length ? s.puntosVenta : [s.puntoVenta]).includes(e.puntoVenta))
  return porPv?.nombre ?? e.sucursal
}

const sinMarcas = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
const mismaSucursal = (a: string, b: string) => sinMarcas(a) === sinMarcas(b)

/** Sucursal: lo que se subió de sus facturas de hoy, hasta que se cargue el Excel de Quiter (solo las de sus puntos de venta). */
export function EnEsperaSucursal() {
  const { datos, sucursal } = useApp()
  const [abierta, setAbierta] = useState(false)
  const sucursales = datos?.meta.sucursales ?? []
  const lista = (datos?.enEspera ?? []).filter((e) => !e.asociado && mismaSucursal(sucursalDeEspera(e, sucursales), sucursal))
  if (!lista.length) return null
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
      <button type="button" onClick={() => setAbierta((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left text-sm">
        <span className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-marca" />
          <strong>{lista.length} PDF de facturas de hoy</strong>
          <span className="text-slate-600">se unen a su factura cuando Cobranzas cargue el Excel de Quiter</span>
        </span>
        {abierta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {abierta && <Lista lista={lista} conSucursal={false} />}
    </div>
  )
}
