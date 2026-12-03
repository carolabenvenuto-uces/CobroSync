import { useMemo, useState } from 'react'
import { BellRing, CalendarClock, FileText, Mail, RotateCcw, Save, Timer } from 'lucide-react'
import { Card, CardTitulo, EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { useApp } from '../context/AppContext'
import { Backups } from '../components/Backups'
import { NombresDePdf } from '../components/NombresDePdf'
import { AVISOS_INICIALES, INFORME_INICIAL, PLAZOS_INICIALES, type Ajustes as AjustesGuardados, type AjustesInforme, type Plazos } from '../domain/plazos'
import { bajarInformeEnGoogle, informeDePruebaEnGoogle } from '../services/google'
import { armarMailPresentacion, ASUNTO_PRESENTACION, DATOS_MAIL_PRESENTACION, TEXTO_PRESENTACION } from '../domain/mailPresentacion'
import type { Comprobante } from '../domain/tipos'
import { esperaALaSucursal } from '../domain/sucursales'
import { armarTexto, DATOS_DE_TEXTO, TEXTOS_INICIALES, type TextosAvisos } from '../domain/textos'
import { formatoPesos } from '../lib/formato'

/**
 * Ajustes de Cobranzas: los plazos de la documentación (común y MiPyME), cómo se reconoce una
 * factura MiPyME y los avisos por mail. Con Google se guardan en la pestaña Config.
 */
export default function Ajustes() {
  const { datos, hoy, fuente, guardarAjustes } = useApp()
  const { aseguradoras, meta, comprobantes } = datos!
  const [plazos, setPlazos] = useState<Plazos>({ ...PLAZOS_INICIALES, ...(meta.plazos ?? {}) })
  const [sinFce, setSinFce] = useState<Set<string>>(new Set(aseguradoras.filter((a) => a.recibeFce === false).map((a) => a.id)))
  const [avisos, setAvisos] = useState<AjustesGuardados['avisos']>(meta.avisos ?? AVISOS_INICIALES)
  const [textos, setTextos] = useState<TextosAvisos>({ ...TEXTOS_INICIALES, ...(meta.textos ?? {}) })
  const [puntos, setPuntos] = useState(plazos.puntosVentaMipyme.join(', '))
  const [estado, setEstado] = useState<{ texto: string; error?: boolean } | null>(null)
  const [informe, setInforme] = useState<AjustesInforme>({ ...INFORME_INICIAL, ...(meta.informe ?? {}), texto: meta.informe?.texto || INFORME_INICIAL.texto, asunto: meta.informe?.asunto || INFORME_INICIAL.asunto })
  const [informeEstado, setInformeEstado] = useState<string | null>(null)
  const [plantilla, setPlantilla] = useState({
    asunto: meta.plantillaPresentacion?.asunto || ASUNTO_PRESENTACION,
    texto: meta.plantillaPresentacion?.texto || TEXTO_PRESENTACION,
  })
  // Para ver cómo queda: una factura de ejemplo
  const ejemplo = armarMailPresentacion(
    plantilla,
    { tipo: 'FC', puntoVenta: 21, numero: 20834, siniestro: '104-4-137055', patente: 'AB123CD', total: 1234567.89, reenviar: null } as unknown as Comprobante,
    { id: 'x', nombre: 'Compañía', razonSocial: 'COMPAÑÍA DE SEGUROS S.A.', email: '', plazoPagoDias: 30 },
  )
  const conGoogle = fuente.tipo === 'google'

  const plazosAGuardar: Plazos = { ...plazos, puntosVentaMipyme: puntos.split(/[^0-9]+/).filter(Boolean).map(Number) }

  // Cuántas facturas pendientes de documentación serían MiPyME con estos ajustes
  const vistaPrevia = useMemo(() => {
    const pendientes = comprobantes.filter((c) => esperaALaSucursal(c, hoy))
    const mipyme = pendientes.filter(
      (c) =>
        plazosAGuardar.puntosVentaMipyme.includes(c.puntoVenta) ||
        (!sinFce.has(c.aseguradoraId) && c.tipo === 'FC' && c.total >= plazosAGuardar.montoMinimoMipyme),
    )
    return { pendientes: pendientes.length, mipyme: mipyme.length }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comprobantes, hoy, sinFce, plazos.montoMinimoMipyme, puntos])

  const numero = (clave: keyof Omit<Plazos, 'puntosVentaMipyme'>, etiqueta: string, ayuda: string, max = 60) => (
    <label className="block text-xs font-semibold text-slate-500">
      {etiqueta}
      <input
        type="number"
        min={1}
        max={max}
        value={plazos[clave]}
        onChange={(e) => setPlazos({ ...plazos, [clave]: Math.max(1, Number(e.target.value) || 1) })}
        className={`${claseSelect} mt-1 block w-28`}
      />
      <span className="mt-1 block font-normal text-slate-400">{ayuda}</span>
    </label>
  )

  async function guardar() {
    const errores: string[] = []
    if (plazos.mipyme > plazos.comun) errores.push('el plazo MiPyME no puede ser más largo que el común')
    if (plazos.criticaComun <= plazos.comun) errores.push('las críticas tienen que ser más días que el plazo común')
    if (plazos.criticaMipyme <= plazos.mipyme) errores.push('las críticas MiPyME tienen que ser más días que su plazo')
    if (errores.length) {
      setEstado({ texto: `Falta corregir: ${errores.join('; ')}.`, error: true })
      return
    }
    try {
      setEstado({ texto: 'Guardando…' })
      await guardarAjustes({ plazos: plazosAGuardar, companiasSinFce: [...sinFce], avisos, textos, informe, plantillaPresentacion: plantilla })
      setEstado({ texto: conGoogle ? 'Listo: se guardó en la pestaña Config. Ya rige para todos.' : 'Listo: se guardó.' })
    } catch (e) {
      setEstado({ texto: e instanceof Error ? e.message : String(e), error: true })
    }
  }

  return (
    <>
      <EncabezadoPagina
        titulo="Ajustes"
        subtitulo="Plazos de la documentación, facturas MiPyME, notificaciones y mails"
        acciones={
          <button
            type="button"
            onClick={() => void guardar()}
            className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro"
          >
            <Save className="h-4 w-4" /> Guardar
          </button>
        }
      />
      {estado && (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-sm ${estado.error ? 'border-sem-rojo/30 bg-sem-rojo/5 text-red-900' : 'border-esmeralda/30 bg-esmeralda/5 text-teal-900'}`}
        >
          {estado.texto}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <Timer className="h-4 w-4 text-marca" /> Plazos
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-4 text-xs text-slate-500">
            Días corridos. Los de la sucursal se cuentan desde la fecha de la factura; la espera de un reclamo, desde el reclamo.
          </p>
          <div className="grid grid-cols-2 gap-4">
            {numero('comun', 'Factura común', 'Después pasa a atrasada')}
            {numero('mipyme', 'Factura MiPyME', 'Más corto: la compañía tiene pocos días para aceptarla')}
            {numero('criticaComun', 'Crítica (común) desde', 'Le llega a Gerencia', 90)}
            {numero('criticaMipyme', 'Crítica (MiPyME) desde', 'Le llega a Gerencia', 90)}
            {numero('respuestaReclamo', 'Espera de respuesta a un reclamo', 'Después: volver a reclamar (con 3, pedir apoyo a Gerencia)', 30)}
          </div>
        </Card>

        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-marca" /> Cómo se reconoce una factura MiPyME
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-4 text-xs text-slate-500">
            En Quiter se ven iguales ("FC E"). Es MiPyME cuando va a una compañía que recibe factura de crédito y el total llega al monto mínimo vigente.
          </p>
          <div className="flex flex-wrap gap-4">
            <label className="block text-xs font-semibold text-slate-500">
              Monto mínimo (total)
              <input
                type="number"
                min={0}
                value={plazos.montoMinimoMipyme}
                onChange={(e) => setPlazos({ ...plazos, montoMinimoMipyme: Number(e.target.value) || 0 })}
                className={`${claseSelect} mt-1 block w-40`}
              />
              <span className="mt-1 block font-normal text-slate-400">{formatoPesos(plazos.montoMinimoMipyme)}</span>
            </label>
            <label className="block text-xs font-semibold text-slate-500">
              Puntos de venta solo MiPyME (opcional)
              <input value={puntos} onChange={(e) => setPuntos(e.target.value)} placeholder="por ejemplo 50" className={`${claseSelect} mt-1 block w-40`} />
              <span className="mt-1 block font-normal text-slate-400">Separados por coma</span>
            </label>
          </div>
          <div className="mt-4 text-xs font-semibold text-slate-500">Compañías que reciben factura de crédito MiPyME</div>
          <div className="mt-2 grid max-h-48 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto text-sm">
            {aseguradoras.map((a) => (
              <label key={a.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!sinFce.has(a.id)}
                  onChange={(e) => {
                    const n = new Set(sinFce)
                    if (e.target.checked) n.delete(a.id)
                    else n.add(a.id)
                    setSinFce(n)
                  }}
                />
                {a.nombre}
              </label>
            ))}
          </div>
          <p className="mt-3 rounded-lg bg-fondo px-3 py-2 text-xs text-slate-600">
            Con estos ajustes, <strong>{vistaPrevia.mipyme}</strong> de las {vistaPrevia.pendientes} facturas que hoy esperan documentación son MiPyME.
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <BellRing className="h-4 w-4 text-marca" /> Textos de las notificaciones a Gerencia
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-4 text-xs text-slate-500">
            Entre llaves van los datos que completa CobroSync: {DATOS_DE_TEXTO.map((d) => (
              <code key={d} className="mx-0.5 rounded bg-fondo px-1 py-0.5 text-[11px] text-noche">{d}</code>
            ))}
            . Abajo de cada uno se ve cómo queda.
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {(
              [
                { clave: 'apoyo', titulo: 'La compañía no responde 3 reclamos', ejemplo: { compania: 'Sancor', cantidad: 2 } },
                { clave: 'critica', titulo: 'Facturas críticas por falta de documentación', ejemplo: { sucursal: 'Alvarez Thomas', cantidad: 5, dias: plazos.criticaComun } },
              ] as const
            ).map((t) => (
              <label key={t.clave} className="block text-xs font-semibold text-slate-500">
                <span className="flex items-center justify-between">
                  {t.titulo}
                  {textos[t.clave] !== TEXTOS_INICIALES[t.clave] && (
                    <button
                      type="button"
                      onClick={() => setTextos({ ...textos, [t.clave]: TEXTOS_INICIALES[t.clave] })}
                      className="inline-flex items-center gap-1 font-normal text-marca hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Texto original
                    </button>
                  )}
                </span>
                <textarea
                  rows={3}
                  value={textos[t.clave]}
                  onChange={(e) => setTextos({ ...textos, [t.clave]: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-noche focus:border-marca focus:outline-none"
                />
                <span className="mt-1 block rounded-lg bg-fondo px-3 py-2 font-normal text-slate-700">
                  {armarTexto(textos[t.clave] || TEXTOS_INICIALES[t.clave], t.ejemplo)}
                </span>
              </label>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <Mail className="h-4 w-4 text-marca" /> Avisos por mail
            </span>
          </CardTitulo>
          <ul className="-mt-2 mb-4 list-disc space-y-1 pl-5 text-xs text-slate-600">
            <li>Salen solo los <strong>lunes a las 8</strong>. Si no hay nada pendiente, no sale ningún mail.</li>
            <li>Al gerente de cada sucursal: sus facturas que pasaron el plazo (su correo está en la pestaña Sucursales).</li>
            <li>A Gerencia General: las compañías que no respondieron 3 reclamos y las facturas críticas, agrupadas.</li>
            <li>Durante la semana, todos lo ven en las notificaciones de CobroSync.</li>
          </ul>
          <div className="flex flex-wrap items-end gap-6">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={avisos.porMail} onChange={(e) => setAvisos({ ...avisos, porMail: e.target.checked })} />
              Mandar los mails de los lunes
            </label>
            <label className="block flex-1 text-xs font-semibold text-slate-500">
              Correos de Gerencia General
              <input
                value={avisos.correosGerencia}
                onChange={(e) => setAvisos({ ...avisos, correosGerencia: e.target.value })}
                placeholder="nombre@empresa.com.ar, otro@empresa.com.ar"
                className={`${claseSelect} mt-1 block w-full max-w-xl`}
              />
            </label>
          </div>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Correo para los reportes de problemas técnicos (solo la desarrolladora)
            <input
              type="email"
              value={avisos.correoSoporte ?? ''}
              onChange={(e) => setAvisos({ ...avisos, correoSoporte: e.target.value })}
              placeholder="nombre@empresa.com.ar"
              className={`${claseSelect} mt-1 block w-full max-w-md`}
            />
            <span className="mt-1 block font-normal text-slate-500">Los avisos de Soporte técnico llegan solo a este correo, no al resto del sector.</span>
          </label>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Nombre de quien da soporte
            <input
              value={avisos.nombreSoporte ?? ''}
              onChange={(e) => setAvisos({ ...avisos, nombreSoporte: e.target.value })}
              placeholder="Nombre y apellido"
              className={`${claseSelect} mt-1 block w-full max-w-md`}
            />
            <span className="mt-1 block font-normal text-slate-500">Aparece en la ventana de Soporte técnico, para que se sepa a quién se le escribe. El correo no se muestra.</span>
          </label>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <Mail className="h-4 w-4 text-marca" /> Mail de presentación a las compañías
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-3 text-xs text-slate-600">
            El que sale desde Presentar → Enviar por mail, uno por factura. Los datos van entre llaves; si una factura no tiene un dato (por ejemplo,
            la patente), se saca esa parte del asunto y ese renglón del texto. Al reenviar, el asunto empieza con "Reenvío de documentación".
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-500">
                Asunto
                <input value={plantilla.asunto} onChange={(e) => setPlantilla({ ...plantilla, asunto: e.target.value })} className={`${claseSelect} mt-1 block w-full`} />
              </label>
              <label className="block text-xs font-semibold text-slate-500">
                Texto
                <textarea rows={12} value={plantilla.texto} onChange={(e) => setPlantilla({ ...plantilla, texto: e.target.value })} className={`${claseSelect} mt-1 block w-full font-normal`} />
              </label>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                {DATOS_MAIL_PRESENTACION.map(([dato, ayuda]) => (
                  <span key={dato} title={ayuda} className="rounded bg-fondo px-1.5 py-0.5 font-mono">
                    {dato}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setPlantilla({ asunto: ASUNTO_PRESENTACION, texto: TEXTO_PRESENTACION })}
                  className="ml-auto font-semibold text-marca hover:underline"
                >
                  Volver al de siempre
                </button>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-fondo p-3 text-xs">
              <div className="mb-1 font-semibold text-slate-500">Así queda (factura de ejemplo)</div>
              <div className="font-semibold">{ejemplo.asunto}</div>
              <div className="mt-2 whitespace-pre-wrap">{ejemplo.texto}</div>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Se guarda con el botón Guardar de arriba.</p>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <FileText className="h-4 w-4 text-marca" /> Informe semanal
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-4 text-xs text-slate-600">
            Dos PDF: el informe (lo facturado, cobrado y pendiente del año, el ingreso a los bancos y la previsión de cobros del mes por semana) y
            el pendiente de las sucursales (falta de documentación y rechazos o pedidos sin responder, por sucursal). Salen juntos por mail desde la
            cuenta de CobroSync. Cobranzas y Gerencia también los bajan desde Informes.
          </p>
          <div className="flex flex-wrap items-end gap-6">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={informe.activo} onChange={(e) => setInforme({ ...informe, activo: e.target.checked })} />
              Mandarlo todos los viernes
            </label>
            <label className="block text-xs font-semibold text-slate-500">
              A partir de las
              <select value={informe.hora} onChange={(e) => setInforme({ ...informe, hora: Number(e.target.value) })} className={`${claseSelect} mt-1 block`}>
                {Array.from({ length: 13 }, (_, i) => i + 8).map((h) => (
                  <option key={h} value={h}>{h}:00</option>
                ))}
              </select>
            </label>
            <label className="block flex-1 text-xs font-semibold text-slate-500">
              A quiénes
              <input
                value={informe.correos}
                onChange={(e) => setInforme({ ...informe, correos: e.target.value })}
                placeholder="nombre@empresa.com.ar, otro@empresa.com.ar"
                className={`${claseSelect} mt-1 block w-full max-w-xl`}
              />
            </label>
          </div>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Asunto
            <input value={informe.asunto} onChange={(e) => setInforme({ ...informe, asunto: e.target.value })} className={`${claseSelect} mt-1 block w-full max-w-xl`} />
          </label>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Texto del mail
            <textarea rows={8} value={informe.texto} onChange={(e) => setInforme({ ...informe, texto: e.target.value })} className={`${claseSelect} mt-1 block w-full max-w-xl font-normal`} />
          </label>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Cobrado este año de facturas del año anterior
            <input
              type="number"
              step="0.01"
              value={informe.cobradoAnioAnterior || ''}
              onChange={(e) => setInforme({ ...informe, cobradoAnioAnterior: Number(e.target.value) || 0 })}
              placeholder="Por ejemplo 1037018962"
              className={`${claseSelect} mt-1 block w-56`}
            />
            <span className="mt-1 block font-normal text-slate-500">
              Esas facturas no están en CobroSync: se suma al ingreso a los bancos. Actualizalo cuando cambie ({formatoPesos(informe.cobradoAnioAnterior)}).
            </span>
          </label>
          {conGoogle && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setInformeEstado('Armando el PDF…')
                  bajarInformeEnGoogle()
                    .then(() => setInformeEstado(null))
                    .catch((e: Error) => setInformeEstado(e.message))
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-fondo"
              >
                Bajar el informe
              </button>
              <button
                type="button"
                onClick={() => {
                  setInformeEstado('Armando el PDF…')
                  bajarInformeEnGoogle('sucursales')
                    .then(() => setInformeEstado(null))
                    .catch((e: Error) => setInformeEstado(e.message))
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-fondo"
              >
                Bajar el pendiente de las sucursales
              </button>
              <button
                type="button"
                onClick={() => {
                  setInformeEstado('Mandando…')
                  informeDePruebaEnGoogle()
                    .then((r) => setInformeEstado(`Listo: se mandó a ${r.para}.`))
                    .catch((e: Error) => setInformeEstado(e.message))
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-fondo"
              >
                Mandármelo de prueba
              </button>
              {informeEstado && <span className="text-xs text-slate-600">{informeEstado}</span>}
              <span className="w-full text-[11px] text-slate-500">La prueba usa el asunto y el texto guardados: guardá antes de probar.</span>
            </div>
          )}
        </Card>
      </div>
      {conGoogle && <NombresDePdf />}
      {conGoogle && <Backups />}
    </>
  )
}
