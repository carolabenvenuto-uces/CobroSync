import { useMemo } from 'react'
import { CalendarClock, Timer } from 'lucide-react'
import { Card, CardTitulo, EncabezadoPagina } from '../components/ui/Card'
import { claseSelect } from '../components/ui/Estados'
import { useApp } from '../context/AppContext'
import { Backups } from '../components/Backups'
import { NombresDePdf } from '../components/NombresDePdf'
import type { Plazos } from '../domain/plazos'
import { esperaALaSucursal } from '../domain/sucursales'
import { formatoPesos } from '../lib/formato'
import { useAjustes } from './ajustes/useAjustes'

/**
 * Ajustes de Cobranzas → Plazos: los plazos de la documentación (común y MiPyME) y cómo se reconoce
 * una factura MiPyME. Los correos están en su propia solapa. Con Google se guardan en la pestaña Config.
 */
export default function Ajustes() {
  const { datos, hoy } = useApp()
  const { aseguradoras, comprobantes } = datos!
  const { plazos, setPlazos, puntos, setPuntos, sinFce, setSinFce, plazosAGuardar, conGoogle, barra } = useAjustes()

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

  return (
    <>
      <EncabezadoPagina titulo="Ajustes" subtitulo="Plazos de la documentación y facturas MiPyME" />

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
      </div>
      {conGoogle && <NombresDePdf />}
      {conGoogle && <Backups />}
      {barra}
    </>
  )
}
