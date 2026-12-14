import { useState, type ReactNode } from 'react'
import { BellRing, CirclePause, FileText, LifeBuoy, Mail, Megaphone, RotateCcw, Send } from 'lucide-react'
import { Card, CardTitulo, EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { ListaEditable } from '../components/ListaEditable'
import { bajarInformeEnGoogle, informeDePruebaEnGoogle } from '../services/google'
import { armarMailPresentacion, armarMailSiniestro, ASUNTO_PRESENTACION, ASUNTO_SINIESTRO, DATOS_MAIL_PRESENTACION, DATOS_MAIL_SINIESTRO, TEXTO_PRESENTACION, TEXTO_SINIESTRO } from '../domain/mailPresentacion'
import type { Comprobante } from '../domain/tipos'
import { armarMailReclamo, ASUNTO_RECLAMO, CIERRE_RECLAMO, DATOS_MAIL_RECLAMO, INICIO_RECLAMO } from '../domain/mailReclamo'
import { armarTexto, DATOS_DE_TEXTO, TEXTOS_INICIALES } from '../domain/textos'
import { formatoPesos } from '../lib/formato'
import { INFORME_INICIAL } from '../domain/plazos'
import { useAjustes } from './ajustes/useAjustes'

type Correo = 'presentacion' | 'siniestro' | 'reclamo' | 'avisos' | 'informe' | 'soporte'

/** Ajustes → Correos: cada mail que manda CobroSync, uno por vez. Se guardan con la barra de abajo. */
export default function Correos() {
  const { plazos, avisos, setAvisos, textos, setTextos, informe, setInforme, plantilla, setPlantilla, plantillaSiniestro, setPlantillaSiniestro, plantillaReclamo, setPlantillaReclamo, conGoogle, barra } = useAjustes()
  const [elegido, setElegido] = useState<Correo>('presentacion')
  const [informeEstado, setInformeEstado] = useState<string | null>(null)
  // Para ver cómo queda: una factura de ejemplo
  const ejemplo = armarMailPresentacion(
    plantilla,
    { tipo: 'FC', puntoVenta: 21, numero: 20834, siniestro: '104-4-137055', patente: 'AB123CD', total: 1234567.89, reenviar: null } as unknown as Comprobante,
    { id: 'x', nombre: 'Compañía', razonSocial: 'COMPAÑÍA DE SEGUROS S.A.', email: '', plazoPagoDias: 30 },
  )
  const ejemploSiniestro = armarMailSiniestro(
    plantillaSiniestro,
    { tipo: 'FC', puntoVenta: 21, numero: 20834, siniestro: '588743', patente: 'AB123CD', total: 1234567.89, reenviar: null } as unknown as Comprobante,
    { id: 'x', nombre: 'Compañía', razonSocial: 'COMPAÑÍA DE SEGUROS S.A.', email: '', plazoPagoDias: 30 },
  )

  const ejemploReclamo = armarMailReclamo(
    plantillaReclamo,
    [
      { tipo: 'FC', fecha: '2026-01-16', ref: '7039461', sucursal: 'A. Thomas', puntoVenta: 21, numero: 16166, siniestro: '42501797430', patente: '', total: 1386465.61, reclamos: [{ fecha: '2026-07-03' }] },
      { tipo: 'FC', fecha: '2026-02-18', ref: '7124537', sucursal: 'Triunvirato', puntoVenta: 19, numero: 14471, siniestro: '42501817355', patente: '', total: 22911.74, reclamos: [] },
    ] as unknown as Comprobante[],
    { id: 'x', nombre: 'Compañía', email: '', plazoPagoDias: 30 },
    { id: 'x', nombre: 'Compañía', email: 'proveedores@compania.com.ar', plazoPagoDias: 30, canal: 'ambas' },
    'ORION',
  )

  const opciones: { id: Correo; icono: ReactNode; titulo: string; detalle: string; estado?: { texto: string; activo: boolean } }[] = [
    { id: 'presentacion', icono: <Send className="h-5 w-5" />, titulo: 'Presentación a las compañías', detalle: 'El que sale desde Presentar, uno por factura' },
    { id: 'siniestro', icono: <CirclePause className="h-5 w-5" />, titulo: 'Siniestro no habilitado', detalle: 'Para que lo habiliten en la plataforma' },
    { id: 'reclamo', icono: <Megaphone className="h-5 w-5" />, titulo: 'Reclamo de pago', detalle: 'Desde Reclamos, con la tabla de las vencidas' },
    {
      id: 'avisos',
      icono: <BellRing className="h-5 w-5" />,
      titulo: 'Avisos de los viernes',
      detalle: `A los gerentes y a Gerencia General, los viernes desde las ${avisos.hora ?? 17}`,
      estado: { texto: avisos.porMail ? 'Activos' : 'Apagados', activo: avisos.porMail },
    },
    {
      id: 'informe',
      icono: <FileText className="h-5 w-5" />,
      titulo: 'Informe semanal',
      detalle: 'Los viernes, con los dos PDF',
      estado: { texto: informe.activo ? 'Activo' : 'Apagado', activo: informe.activo },
    },
    { id: 'soporte', icono: <LifeBuoy className="h-5 w-5" />, titulo: 'Soporte técnico', detalle: 'A quién le llegan los reportes de problemas' },
  ]

  return (
    <>
      <EncabezadoPagina titulo="Correos" subtitulo="Los mails que manda CobroSync. Elegí cuál querés cambiar." />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {opciones.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => setElegido(o.id)}
            aria-pressed={elegido === o.id}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${elegido === o.id ? 'border-marca bg-marca/5 ring-2 ring-marca/20' : 'border-slate-200 bg-white hover:border-marca/40'}`}
          >
            <span className={`rounded-lg p-2 ${elegido === o.id ? 'bg-marca text-white' : 'bg-fondo text-marca'}`}>{o.icono}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-noche">{o.titulo}</span>
              <span className="block text-xs text-slate-500">{o.detalle}</span>
              {o.estado && (
                <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${o.estado.activo ? 'bg-esmeralda/10 text-teal-800' : 'bg-slate-100 text-slate-500'}`}>
                  {o.estado.texto}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      <div className="grid gap-4">
        {elegido === 'presentacion' && (
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <Send className="h-4 w-4 text-marca" /> Mail de presentación a las compañías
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
                  </Card>
        )}
        {elegido === 'siniestro' && (
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <CirclePause className="h-4 w-4 text-marca" /> Siniestro no habilitado en la plataforma
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-3 text-xs text-slate-600">
            El que sale desde Presentar → Siniestro no habilitado, uno por factura, a quien lo habilita en la plataforma (se carga en Compañías).
            La factura queda en pausa hasta que lo habiliten. Los datos van entre llaves.
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-500">
                Asunto
                <input value={plantillaSiniestro.asunto} onChange={(e) => setPlantillaSiniestro({ ...plantillaSiniestro, asunto: e.target.value })} className={`${claseSelect} mt-1 block w-full`} />
              </label>
              <label className="block text-xs font-semibold text-slate-500">
                Texto
                <textarea rows={12} value={plantillaSiniestro.texto} onChange={(e) => setPlantillaSiniestro({ ...plantillaSiniestro, texto: e.target.value })} className={`${claseSelect} mt-1 block w-full font-normal`} />
              </label>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                {DATOS_MAIL_SINIESTRO.map(([dato, ayuda]) => (
                  <span key={dato} title={ayuda} className="rounded bg-fondo px-1.5 py-0.5 font-mono">
                    {dato}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setPlantillaSiniestro({ asunto: ASUNTO_SINIESTRO, texto: TEXTO_SINIESTRO })}
                  className="ml-auto font-semibold text-marca hover:underline"
                >
                  Volver al de siempre
                </button>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-fondo p-3 text-xs">
              <div className="mb-1 font-semibold text-slate-500">Así queda (factura de ejemplo)</div>
              <div className="font-semibold">{ejemploSiniestro.asunto}</div>
              <div className="mt-2 whitespace-pre-wrap">{ejemploSiniestro.texto}</div>
            </div>
          </div>
                  </Card>
        )}
        {elegido === 'reclamo' && (
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-marca" /> Reclamo de pago
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-3 text-xs text-slate-600">
            El que sale desde Reclamos → Enviar reclamo, uno por compañía, a sus mails de reclamos. Lleva un Excel con las facturas (con una columna para que la compañía comente cada una) y el PDF de cada factura con su orden. Los datos van entre llaves.
          </p>
          <div className="mb-4 max-w-xl">
            <ListaEditable titulo="Con copia a (en todos los reclamos)" valor={plantillaReclamo.cc} tipo="mail" ejemplo="nombre@svaauto.com.ar" ayuda="Al mandar uno se pueden sacar o sumar otros." onCambiar={(v) => setPlantillaReclamo({ ...plantillaReclamo, cc: v })} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-500">
                Asunto
                <input value={plantillaReclamo.asunto} onChange={(e) => setPlantillaReclamo({ ...plantillaReclamo, asunto: e.target.value })} className={`${claseSelect} mt-1 block w-full`} />
              </label>
              <label className="block text-xs font-semibold text-slate-500">
                Inicio (antes de la tabla)
                <textarea rows={6} value={plantillaReclamo.inicio} onChange={(e) => setPlantillaReclamo({ ...plantillaReclamo, inicio: e.target.value })} className={`${claseSelect} mt-1 block w-full font-normal`} />
              </label>
              <label className="block text-xs font-semibold text-slate-500">
                Cierre (después de la tabla)
                <textarea rows={8} value={plantillaReclamo.cierre} onChange={(e) => setPlantillaReclamo({ ...plantillaReclamo, cierre: e.target.value })} className={`${claseSelect} mt-1 block w-full font-normal`} />
              </label>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                {DATOS_MAIL_RECLAMO.map(([dato, ayuda]) => (
                  <span key={dato} title={ayuda} className="rounded bg-fondo px-1.5 py-0.5 font-mono">
                    {dato}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setPlantillaReclamo({ ...plantillaReclamo, asunto: ASUNTO_RECLAMO, inicio: INICIO_RECLAMO, cierre: CIERRE_RECLAMO })}
                  className="ml-auto font-semibold text-marca hover:underline"
                >
                  Volver al de siempre
                </button>
              </div>
            </div>
            <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-xs">
              <div className="mb-1 font-semibold text-slate-500">Así queda (dos facturas de ejemplo)</div>
              <div className="mb-2 font-semibold">{ejemploReclamo.asunto}</div>
              <div dangerouslySetInnerHTML={{ __html: ejemploReclamo.html }} />
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                Adjuntos:
                <span className="rounded bg-fondo px-1.5 py-0.5">Reclamo COMPAÑÍA 14-12-2026.xlsx</span>
                <span className="rounded bg-fondo px-1.5 py-0.5">21-16166 FC OR.pdf</span>
                <span className="rounded bg-fondo px-1.5 py-0.5">19-14471 FC OR.pdf</span>
              </div>
            </div>
          </div>
        </Card>
        )}
        {elegido === 'avisos' && (
          <>
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <Mail className="h-4 w-4 text-marca" /> Avisos de los viernes
            </span>
          </CardTitulo>
          <ul className="-mt-2 mb-4 list-disc space-y-1 pl-5 text-xs text-slate-600">
            <li>Salen solo los <strong>viernes, a partir de las {avisos.hora ?? 17}</strong>. Si no hay nada pendiente, no sale ningún mail.</li>
            <li>Al gerente de cada sucursal: sus facturas que pasaron el plazo (su correo está en la pestaña Sucursales).</li>
            <li>A Gerencia General: las compañías que no respondieron 3 reclamos y las facturas críticas, agrupadas.</li>
            <li>Durante la semana, todos lo ven en las notificaciones de CobroSync.</li>
          </ul>
          <div className="flex flex-wrap items-end gap-6">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={avisos.porMail} onChange={(e) => setAvisos({ ...avisos, porMail: e.target.checked })} />
              Mandar los mails de los viernes
            </label>
            <label className="block text-xs font-semibold text-slate-500">
              A partir de las
              <select value={avisos.hora ?? 17} onChange={(e) => setAvisos({ ...avisos, hora: Number(e.target.value) })} className={`${claseSelect} mt-1 block`}>
                {Array.from({ length: 13 }, (_, i) => i + 8).map((h) => (
                  <option key={h} value={h}>{h}:00</option>
                ))}
              </select>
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
        </Card>
        <Card>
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
          </>
        )}
        {elegido === 'informe' && (
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <FileText className="h-4 w-4 text-marca" /> Informe semanal
            </span>
          </CardTitulo>
          <p className="-mt-2 mb-4 text-xs text-slate-600">
            Van juntos por mail desde la cuenta de CobroSync: el informe (PDF), el pendiente de las sucursales (PDF, una hoja con cantidad e importe por
            sucursal) y el detalle de esas facturas (Excel, una solapa por sucursal). El informe también lo bajan Cobranzas y Gerencia desde Resumen.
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
            {/* Uno por renglón, con una cruz para sacarlo: se ven todos y no se cuela un error de tipeo */}
            <div className="max-w-xl flex-1">
              <ListaEditable titulo="A quiénes" valor={informe.correos} tipo="mail" ejemplo="nombre@svaauto.com.ar" onCambiar={(v) => setInforme({ ...informe, correos: v })} />
            </div>
          </div>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Asunto
            <input value={informe.asunto} onChange={(e) => setInforme({ ...informe, asunto: e.target.value })} className={`${claseSelect} mt-1 block w-full max-w-xl`} />
          </label>
          <label className="mt-4 block text-xs font-semibold text-slate-500">
            Texto del mail
            <textarea rows={12} value={informe.texto} onChange={(e) => setInforme({ ...informe, texto: e.target.value })} className={`${claseSelect} mt-1 block w-full max-w-xl font-normal`} />
          </label>
          <button
            type="button"
            onClick={() => setInforme({ ...informe, asunto: INFORME_INICIAL.asunto, texto: INFORME_INICIAL.texto })}
            className="mt-1 text-xs font-semibold text-marca hover:underline"
          >
            Usar el texto sugerido
          </button>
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
                  setInformeEstado('Armando el Excel…')
                  bajarInformeEnGoogle('detalle')
                    .then(() => setInformeEstado(null))
                    .catch((e: Error) => setInformeEstado(e.message))
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-fondo"
              >
                Bajar el detalle (Excel)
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
        )}
        {elegido === 'soporte' && (
        <Card>
          <CardTitulo>
            <span className="inline-flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-marca" /> Soporte técnico
            </span>
          </CardTitulo>
          <label className="block text-xs font-semibold text-slate-500">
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
        )}
      </div>
      {barra}
    </>
  )
}
