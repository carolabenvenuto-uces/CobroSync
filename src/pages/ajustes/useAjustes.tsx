import { useEffect, useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { AVISOS_INICIALES, INFORME_INICIAL, PLAZOS_INICIALES, type Ajustes as AjustesGuardados, type AjustesInforme, type Plazos } from '../../domain/plazos'
import { ASUNTO_PRESENTACION, ASUNTO_SINIESTRO, TEXTO_PRESENTACION, TEXTO_SINIESTRO } from '../../domain/mailPresentacion'
import { TEXTOS_INICIALES, type TextosAvisos } from '../../domain/textos'
import { ASUNTO_RECLAMO, CIERRE_RECLAMO, INICIO_RECLAMO, type PlantillaReclamo } from '../../domain/mailReclamo'
import type { Aseguradora, MetaDemo } from '../../domain/tipos'

interface Valores {
  plazos: Plazos
  puntos: string
  sinFce: Set<string>
  avisos: AjustesGuardados['avisos']
  textos: TextosAvisos
  informe: AjustesInforme
  plantilla: { asunto: string; texto: string }
  plantillaSiniestro: { asunto: string; texto: string }
  plantillaReclamo: PlantillaReclamo
}

function desdeLoGuardado(meta: MetaDemo, aseguradoras: Aseguradora[]): Valores {
  const plazos = { ...PLAZOS_INICIALES, ...(meta.plazos ?? {}) }
  return {
    plazos,
    puntos: plazos.puntosVentaMipyme.join(', '),
    sinFce: new Set(aseguradoras.filter((a) => a.recibeFce === false).map((a) => a.id)),
    avisos: meta.avisos ?? AVISOS_INICIALES,
    textos: { ...TEXTOS_INICIALES, ...(meta.textos ?? {}) },
    informe: { ...INFORME_INICIAL, ...(meta.informe ?? {}), texto: meta.informe?.texto || INFORME_INICIAL.texto, asunto: meta.informe?.asunto || INFORME_INICIAL.asunto },
    plantilla: { asunto: meta.plantillaPresentacion?.asunto || ASUNTO_PRESENTACION, texto: meta.plantillaPresentacion?.texto || TEXTO_PRESENTACION },
    plantillaSiniestro: { asunto: meta.plantillaSiniestro?.asunto || ASUNTO_SINIESTRO, texto: meta.plantillaSiniestro?.texto || TEXTO_SINIESTRO },
    plantillaReclamo: { asunto: meta.plantillaReclamo?.asunto || ASUNTO_RECLAMO, inicio: meta.plantillaReclamo?.inicio || INICIO_RECLAMO, cierre: meta.plantillaReclamo?.cierre || CIERRE_RECLAMO, cc: meta.plantillaReclamo?.cc || '' },
  }
}

const huella = (v: Valores) => JSON.stringify({ ...v, sinFce: [...v.sinFce].sort() })

// Lo que se cambió y no se guardó: no se pierde al pasar de una solapa de Ajustes a otra
let borrador: Valores | null = null

/** Estado de Ajustes compartido por sus solapas (Plazos y Correos): se guarda todo junto. */
export function useAjustes() {
  const { datos, fuente, guardarAjustes } = useApp()
  const { aseguradoras, meta } = datos!
  const guardado = desdeLoGuardado(meta, aseguradoras)
  const [v, setV] = useState<Valores>(() => borrador ?? guardado)
  const [estado, setEstado] = useState<{ texto: string; error?: boolean } | null>(null)
  const hayCambios = huella(v) !== huella(guardado)
  useEffect(() => {
    borrador = hayCambios ? v : null
  }, [v, hayCambios])

  const campo =
    <K extends keyof Valores>(k: K) =>
    (valor: Valores[K]) =>
      setV((x) => ({ ...x, [k]: valor }))
  const plazosAGuardar: Plazos = { ...v.plazos, puntosVentaMipyme: v.puntos.split(/[^0-9]+/).filter(Boolean).map(Number) }
  const conGoogle = fuente.tipo === 'google'

  async function guardar() {
    const errores: string[] = []
    if (v.plazos.mipyme > v.plazos.comun) errores.push('el plazo MiPyME no puede ser más largo que el común')
    if (v.plazos.criticaComun <= v.plazos.comun) errores.push('las críticas tienen que ser más días que el plazo común')
    if (v.plazos.criticaMipyme <= v.plazos.mipyme) errores.push('las críticas MiPyME tienen que ser más días que su plazo')
    if (errores.length) {
      setEstado({ texto: `Falta corregir: ${errores.join('; ')}.`, error: true })
      return
    }
    try {
      setEstado({ texto: 'Guardando…' })
      await guardarAjustes({ plazos: plazosAGuardar, companiasSinFce: [...v.sinFce], avisos: v.avisos, textos: v.textos, informe: v.informe, plantillaPresentacion: v.plantilla, plantillaSiniestro: v.plantillaSiniestro, plantillaReclamo: v.plantillaReclamo })
      borrador = null
      setEstado({ texto: conGoogle ? 'Guardado. Ya rige para todos.' : 'Guardado.' })
    } catch (e) {
      setEstado({ texto: e instanceof Error ? e.message : String(e), error: true })
    }
  }
  function descartar() {
    borrador = null
    setV(guardado)
    setEstado(null)
  }

  return {
    ...v,
    setPlazos: campo('plazos'),
    setPuntos: campo('puntos'),
    setSinFce: campo('sinFce'),
    setAvisos: campo('avisos'),
    setTextos: campo('textos'),
    setInforme: campo('informe'),
    setPlantilla: campo('plantilla'),
    setPlantillaSiniestro: campo('plantillaSiniestro'),
    setPlantillaReclamo: campo('plantillaReclamo'),
    plazosAGuardar,
    conGoogle,
    barra: <BarraGuardar hayCambios={hayCambios} estado={estado} onGuardar={() => void guardar()} onDescartar={descartar} />,
  }
}

/** Abajo de la pantalla, siempre a mano: avisa si hay cambios sin guardar. */
function BarraGuardar({
  hayCambios,
  estado,
  onGuardar,
  onDescartar,
}: {
  hayCambios: boolean
  estado: { texto: string; error?: boolean } | null
  onGuardar: () => void
  onDescartar: () => void
}) {
  const guardando = estado?.texto === 'Guardando…'
  return (
    <div className="sticky bottom-0 z-20 mt-6 pb-2">
      <div
        className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 shadow-lg ${hayCambios ? 'border-orange-300 bg-orange-50' : 'border-slate-200 bg-white'}`}
      >
        <span className={`flex-1 text-sm ${estado?.error ? 'font-semibold text-red-800' : hayCambios ? 'font-semibold text-orange-800' : 'text-slate-500'}`}>
          {estado?.error ? estado.texto : hayCambios ? 'Hay cambios sin guardar.' : estado?.texto || 'No hay cambios sin guardar.'}
        </span>
        {hayCambios && (
          <button type="button" onClick={onDescartar} disabled={guardando} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RotateCcw className="h-4 w-4" /> Descartar
          </button>
        )}
        <button
          type="button"
          onClick={onGuardar}
          disabled={!hayCambios || guardando}
          className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-40"
        >
          <Save className="h-4 w-4" /> {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  )
}
