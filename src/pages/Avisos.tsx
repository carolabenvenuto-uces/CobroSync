import { paraPresentar } from '../domain/presentar'
import { useMemo, type ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { BellRing, CalendarX2, Clock, FileCheck, FileClock, Megaphone, MessageSquareWarning, Receipt, Siren, TriangleAlert } from 'lucide-react'
import { EncabezadoPagina } from '../components/ui/Card'
import { useApp, useComprobantes } from '../context/AppContext'
import { estadoReclamo, NOMBRE_ESTADO_RECLAMO } from '../domain/reclamos'
import { plazosActuales, textoCritica } from '../domain/plazos'
import { calcularSemaforo } from '../domain/semaforo'
import { compromisoVencido, diasDeEspera, esperaALaSucursal, nivelEscaneo } from '../domain/sucursales'
import type { Comprobante } from '../domain/tipos'
import { formatoPesos } from '../lib/formato'

export interface Aviso {
  clave: string
  titulo: string
  descripcion: string
  icono: ComponentType<{ className?: string }>
  facturas: Comprobante[]
  /** a dónde lleva, ya filtrado */
  ruta: string
  /** solo para tener a la vista (todavía no hay que hacer nada): no suma al número del menú */
  informativo?: boolean
  /** qué tan urgente es: define el color de la tarjeta */
  prioridad: Prioridad
}

/**
 * Colores de Inicio con el mismo sentido que en toda la plataforma: el color dice quién tiene que actuar
 * (ámbar la sucursal, violeta Cobranzas, azul la compañía); rojo es urgente; gris, nada que hacer todavía.
 * Dentro de cada sector, lo que hay que atender pronto va con el color lleno y lo del día a día, más suave.
 */
export type Prioridad = 'urgente' | 'alta' | 'normal' | 'info'
export type Quien = 'sucursal' | 'cobranzas' | 'compania'
const TONO_QUIEN: Record<Quien, { fuerte: string; suave: string; icono: string; numero: string }> = {
  sucursal: { fuerte: 'border-l-sem-amarillo', suave: 'border-l-sem-amarillo/40', icono: 'bg-amber-50 text-amber-700', numero: 'text-amber-700' },
  cobranzas: { fuerte: 'border-l-etapa-auditoria', suave: 'border-l-etapa-auditoria/40', icono: 'bg-indigo-50 text-marca', numero: 'text-marca' },
  compania: { fuerte: 'border-l-etapa-compania', suave: 'border-l-etapa-compania/40', icono: 'bg-blue-50 text-blue-700', numero: 'text-blue-700' },
}
function colorTarjeta(p: Prioridad, quien: Quien) {
  if (p === 'urgente') return { borde: 'border-l-sem-rojo', icono: 'bg-red-50 text-red-700', numero: 'text-red-700' }
  if (p === 'info') return { borde: 'border-l-slate-300', icono: 'bg-slate-100 text-slate-500', numero: 'text-slate-600' }
  const t = TONO_QUIEN[quien]
  return p === 'alta' ? { borde: t.fuerte, icono: t.icono, numero: t.numero } : { borde: t.suave, icono: t.icono, numero: 'text-noche' }
}
const ETIQUETA_PRIORIDAD: Record<Prioridad, string> = { urgente: 'Urgente', alta: 'Atender pronto', normal: 'Del día a día', info: 'Para tener a la vista' }

export interface SectorAvisos {
  quien: Quien
  sector: string
  explicacion: string
  color: string
  avisos: Aviso[]
}

/** La última intervención de una persona fue una observación o un rechazo que la sucursal no respondió. */
export function observadaSinRespuesta(c: Comprobante): boolean {
  const ultimo = c.eventos.filter((e) => e.area !== 'sistema' && !e.interno).at(-1)
  return ultimo?.tipo === 'rechazo'
}

/** Todos los avisos, agrupados por quién tiene que actuar. También alimenta el contador del menú. */
export function calcularAvisos(comprobantes: Comprobante[], hoy: string): SectorAvisos[] {
  const deSucursal = comprobantes.filter((c) => esperaALaSucursal(c, hoy))
  const etapa = (c: Comprobante) => calcularSemaforo(c, hoy).etapa
  return [
    {
      sector: 'Sucursales',
      quien: 'sucursal',
      explicacion: 'Lo que las sucursales tienen que subir, corregir o informar',
      color: 'border-sem-amarillo',
      avisos: [
        {
          clave: 'criticas',
          prioridad: 'urgente',
          titulo: 'Documentación crítica',
          descripcion: `Sin la documentación completa: ${textoCritica()} (avisado a gerencia general)`,
          icono: Siren,
          facturas: deSucursal.filter((c) => nivelEscaneo(c, diasDeEspera(c, hoy)) === 'critico'),
          ruta: '/app/pendientes?estado=Crítica',
        },
        {
          clave: 'atrasadas',
          prioridad: 'alta',
          titulo: 'Documentación atrasada',
          descripcion: 'Pasó el plazo de la sucursal (va en el resumen de los viernes al gerente)',
          icono: TriangleAlert,
          facturas: deSucursal.filter((c) => nivelEscaneo(c, diasDeEspera(c, hoy)) === 'atrasado'),
          ruta: '/app/pendientes?estado=Atrasada',
        },
        {
          clave: 'en-plazo',
          prioridad: 'info',
          titulo: 'Documentación pendiente al día',
          descripcion: 'Falta la documentación, pero la sucursal todavía está dentro del plazo',
          icono: Clock,
          facturas: deSucursal.filter((c) => nivelEscaneo(c, diasDeEspera(c, hoy)) === 'en_plazo'),
          ruta: '/app/pendientes?estado=En plazo',
          informativo: true,
        },
        {
          clave: 'compromisos',
          prioridad: 'alta',
          titulo: 'Compromisos vencidos',
          descripcion: 'La sucursal prometió una fecha para subirlo y ya pasó',
          icono: CalendarX2,
          facturas: comprobantes.filter((c) => compromisoVencido(c, hoy)),
          ruta: '/app/pendientes?situacion=Compromiso vencido',
        },
        {
          clave: 'observadas',
          prioridad: 'alta',
          titulo: 'Observadas sin respuesta',
          descripcion: 'Se le devolvió a la sucursal y todavía no respondió',
          icono: MessageSquareWarning,
          facturas: deSucursal.filter(observadaSinRespuesta),
          ruta: '/app/pendientes?situacion=Observada sin respuesta',
        },
        {
          clave: 'nc',
          prioridad: 'alta',
          titulo: 'Notas de crédito sin aviso',
          descripcion: 'Aparecieron en Quiter y la sucursal no las informó',
          icono: Receipt,
          facturas: comprobantes.filter((c) => c.tipo === 'NC' && c.ncInformada === false),
          ruta: '/app/control-diario?nc=Sin aviso',
        },
      ],
    },
    {
      sector: 'Cobranzas',
      quien: 'cobranzas',
      explicacion: 'Lo que nos toca a nosotras',
      color: 'border-etapa-auditoria',
      avisos: [
        {
          clave: 'revisar',
          prioridad: 'normal',
          titulo: 'Para revisar y tildar',
          descripcion: 'La sucursal subió la factura y la orden firmada',
          icono: FileCheck,
          facturas: comprobantes.filter((c) => !c.pausa && etapa(c) === 'en_revision'),
          ruta: '/app/revisar',
        },
        {
          clave: 'presentar',
          prioridad: 'normal',
          titulo: 'Para presentar',
          descripcion: 'Documentación aprobada, falta presentarla a la compañía',
          icono: FileClock,
          facturas: comprobantes.filter((c) => paraPresentar(c, hoy)),
          ruta: '/app/presentar',
        },
        {
          clave: 'anulaciones',
          prioridad: 'normal',
          titulo: 'Notas de crédito avisadas',
          descripcion: 'La sucursal avisó una nota de crédito (total o parcial) que todavía no llegó de Quiter',
          icono: Receipt,
          facturas: comprobantes.filter((c) => c.tipo === 'FC' && c.anulacionInformada && c.estado !== 'anulada'),
          ruta: '/app/control-diario?nc=Anulación informada',
        },
      ],
    },
    {
      sector: 'Compañías',
      quien: 'compania',
      explicacion: 'Facturas presentadas que vencieron sin cobrarse',
      color: 'border-etapa-compania',
      avisos: [
        {
          clave: 'sin-reclamar',
          prioridad: 'alta',
          titulo: 'Vencidas sin reclamar',
          descripcion: 'Todavía no se hizo ningún reclamo',
          icono: BellRing,
          facturas: comprobantes.filter((c) => estadoReclamo(c, hoy) === 'sin_reclamar'),
          ruta: '/app/reclamos?estado=Sin reclamar',
        },
        {
          clave: 'volver',
          prioridad: 'alta',
          titulo: 'Volver a reclamar',
          descripcion: `Pasaron ${plazosActuales().respuestaReclamo} días del último reclamo sin respuesta`,
          icono: BellRing,
          facturas: comprobantes.filter((c) => estadoReclamo(c, hoy) === 'volver'),
          ruta: `/app/reclamos?estado=${encodeURIComponent(NOMBRE_ESTADO_RECLAMO.volver)}`,
        },
        {
          clave: 'escalar',
          prioridad: 'urgente',
          titulo: 'Sin respuesta: pedir apoyo a gerencia',
          descripcion: 'La compañía no respondió 3 reclamos',
          icono: Megaphone,
          facturas: comprobantes.filter((c) => estadoReclamo(c, hoy) === 'escalar'),
          ruta: `/app/reclamos?estado=${encodeURIComponent(NOMBRE_ESTADO_RECLAMO.escalar)}`,
        },
      ],
    },
  ]
}

export default function Avisos() {
  const { hoy } = useApp()
  const comprobantes = useComprobantes()
  const sectores = useMemo(() => calcularAvisos(comprobantes, hoy), [comprobantes, hoy])

  return (
    <>
      <EncabezadoPagina
        titulo="Inicio"
        subtitulo="Lo que necesita atención, según quién tiene que actuar"
        sucursal
      />

      {/* Qué significa cada color (el mismo sentido que en el resto de la plataforma) */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {(
          [
            ['border-l-sem-rojo', 'Urgente'],
            ['border-l-sem-amarillo', 'Le toca a la sucursal'],
            ['border-l-etapa-auditoria', 'Le toca a Cobranzas'],
            ['border-l-etapa-compania', 'Le toca a la compañía'],
            ['border-l-slate-300', 'Para tener a la vista'],
          ] as const
        ).map(([borde, texto]) => (
          <span key={texto} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-1 rounded-full border-l-4 ${borde}`} />
            {texto}
          </span>
        ))}
        <span>· más intenso: atender pronto</span>
      </div>

      <div className="space-y-6">
        {sectores.map((s) => (
          <section key={s.sector} className={`rounded-2xl border-l-4 bg-white p-5 shadow-sm ${s.color}`}>
            <div className="mb-4">
              <h2 className="text-lg font-extrabold">{s.sector}</h2>
              <p className="text-sm text-slate-500">{s.explicacion}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {s.avisos.map((a) => {
                const Icono = a.icono
                const monto = a.facturas.reduce((t, c) => t + Math.abs(c.total), 0)
                const vacio = a.facturas.length === 0
                return (
                  <Link
                    key={a.clave}
                    to={a.ruta}
                    title={ETIQUETA_PRIORIDAD[a.prioridad]}
                    className={`group flex items-start gap-4 rounded-xl border border-l-4 p-4 transition ${
                      vacio ? 'border-slate-100 border-l-slate-200 opacity-60' : `border-slate-200 ${colorTarjeta(a.prioridad, s.quien).borde} hover:shadow`
                    }`}
                  >
                    <div className={`rounded-lg p-2.5 ${vacio ? 'bg-slate-100 text-slate-400' : colorTarjeta(a.prioridad, s.quien).icono}`}>
                      <Icono className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-bold">{a.titulo}</h3>
                        <span className={`text-3xl font-extrabold tabular-nums ${vacio ? '' : colorTarjeta(a.prioridad, s.quien).numero}`}>{a.facturas.length}</span>
                      </div>
                      <p className="text-xs text-slate-500">{a.descripcion}</p>
                      {!vacio && <p className="mt-2 text-sm font-semibold tabular-nums">{formatoPesos(monto)}</p>}
                      {!vacio && <p className="mt-1 text-xs font-semibold text-marca group-hover:underline">Ver facturas →</p>}
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
