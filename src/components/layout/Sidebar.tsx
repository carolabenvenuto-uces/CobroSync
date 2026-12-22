import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import logoSvaClaro from '../../assets/grupo-sva-claro.png'
import { FIRMA, PRODUCTO, VERSION } from '../../lib/marca'
import { VentanaSoporte } from '../Soporte'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LogOut,
  Landmark,
  BarChart3,
  Building2,
  ClipboardList,
  FileCheck,
  FileText,
  FolderOpen,
  HandCoins,
  LayoutDashboard,
  Megaphone,
  BookOpen,
  LifeBuoy,
  Store,
  Send,
  Settings,
  Eye,
  Check,
  ChevronUp,
  X,
} from 'lucide-react'
import { NOMBRE_ROL, useApp, useComprobantes, type Vista } from '../../context/AppContext'
import { esperaALaSucursal } from '../../domain/sucursales'
import { paraRevisar } from '../../domain/revision'
import { atendidaPorOtra } from '../../domain/pedidos'
import { calcularSemaforo } from '../../domain/semaforo'
import { paraPresentar } from '../../domain/presentar'
import { paraResolver } from '../../domain/resolver'
import { pedidosAbiertos, pedidosParaSucursal } from '../../domain/pedidos'
import { estadoReclamo, RECLAMO_PARA_ACTUAR } from '../../domain/reclamos'
import type { Rol } from '../../domain/tipos'
import { calcularAvisos } from '../../pages/Avisos'
import { Marca } from '../Logo'
import { Campana } from '../Notificaciones'
import { grupoDe } from './Solapas'

interface ItemMenu {
  ruta: string
  etiqueta: string
  icono: ComponentType<{ className?: string }>
  contador?: 'pendientes' | 'alertas' | 'reclamos' | 'revisar' | 'presentar' | 'resolver' | 'pedidos'
  /** solo la ve la administradora (Ajustes) */
  soloAdministradora?: boolean
  /** no se muestra a la administradora (lo tiene en Ajustes) */
  noAdministradora?: boolean
  /** solo si la persona de Cobranzas tiene una sucursal propia (Mi sucursal) */
  soloConSucursalPropia?: boolean
  /** solo la sucursal "Sucursal + compañías" (Control compañías) */
  soloConCompanias?: boolean
}

/**
 * Cada rol tiene su propio menú: Gerencia ve resúmenes, Cobranzas ve todo el detalle
 * y la Sucursal ve solo lo que tiene que hacer.
 */
const MENUS: Record<Rol, { titulo: string; items: ItemMenu[] }[]> = {
  gerencia: [
    {
      titulo: 'Informes',
      items: [
        { ruta: '/app', etiqueta: 'Resumen', icono: LayoutDashboard },
        { ruta: '/app/sucursales', etiqueta: 'Control por sucursal', icono: Store },
        { ruta: '/app/saldos', etiqueta: 'Saldos por compañía', icono: Building2 },
        { ruta: '/app/impacto', etiqueta: 'Impacto económico', icono: HandCoins },
      ],
    },
    { titulo: 'Detalle', items: [{ ruta: '/app/control-diario', etiqueta: 'Detalle de facturas', icono: FileText }] },
  ],
  // Cobranzas: 9 lugares. Lo que antes eran pantallas sueltas ahora son solapas (ver Solapas.tsx)
  auditoria: [
    {
      titulo: '',
      items: [
        { ruta: '/app', etiqueta: 'Inicio', icono: LayoutDashboard, contador: 'alertas' },
        { ruta: '/app/control-diario', etiqueta: 'Control diario', icono: FileText },
        { ruta: '/app/revisar', etiqueta: 'Revisar', icono: FileCheck, contador: 'revisar' },
        { ruta: '/app/presentar', etiqueta: 'Presentar', icono: Send, contador: 'presentar' },
        { ruta: '/app/pendientes', etiqueta: 'Seguimiento', icono: Megaphone, contador: 'pendientes' },
        // Los pagos de las compañías en los bancos (extractos del BBVA y del Galicia)
        { ruta: '/app/ingresos', etiqueta: 'Ingresos', icono: Landmark },
        // Mails, enlaces y acceso a la plataforma de cada compañía; la administradora lo tiene en Ajustes → Compañías
        { ruta: '/app/datos-companias', etiqueta: 'Compañías', icono: Building2, noAdministradora: true },
        // Solo si la persona de Cobranzas tiene una sucursal propia en Usuarios (ellas escanean lo suyo)
        { ruta: '/app/mi-sucursal', etiqueta: 'Mi sucursal', icono: Store, soloConSucursalPropia: true },
        { ruta: '/app/resumen', etiqueta: 'Informes', icono: BarChart3 },
        // Ajustes: solo la administradora (plazos, compañías y planilla)
        { ruta: '/app/ajustes', etiqueta: 'Ajustes', icono: Settings, soloAdministradora: true },
      ],
    },
  ],
  sucursal: [
    {
      titulo: 'Mi sucursal',
      items: [
        { ruta: '/app', etiqueta: 'Mis facturas', icono: ClipboardList, contador: 'pendientes' },
        { ruta: '/app/siniestros', etiqueta: 'Mis siniestros', icono: FolderOpen },
      ],
    },
    // "Sucursal + compañías": lo de Gerencia, sin Control por sucursal ni Impacto económico
    {
      titulo: 'Control compañías',
      items: [
        { ruta: '/app/resumen', etiqueta: 'Resumen', icono: LayoutDashboard, soloConCompanias: true },
        { ruta: '/app/saldos', etiqueta: 'Saldos por compañía', icono: Building2, soloConCompanias: true },
        { ruta: '/app/control-diario', etiqueta: 'Detalle de facturas', icono: FileText, soloConCompanias: true },
      ],
    },
  ],
}

export function Sidebar({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { datos, rol, setRol, usuario, sucursal, setSucursal, hoy, fuente, usarDemo, cerrarSesion, sucursalPropia, administradora, esCuentaAdministradora, vista, veCompanias } = useApp()
  const navigate = useNavigate()
  const comprobantes = useComprobantes()

  const { pathname } = useLocation()
  const enElMenu = MENUS[rol].some((s) => s.items.some((it) => it.ruta === pathname))
  const [soporte, setSoporte] = useState(false)

  const contadores = useMemo(() => {
    if (!datos) return { pendientes: 0, alertas: 0, reclamos: 0, revisar: 0, presentar: 0, resolver: 0, pedidos: 0 }
    const sectores = calcularAvisos(comprobantes, hoy)
    // Revisar, Seguimiento y Reclamos muestran todas las sucursales (se filtran en la tabla): el número, igual
    const todos = datos.comprobantes
    return {
      // En la sucursal, "Mis facturas" cuenta lo que tiene tareas: para subir y rechazos u observaciones
      pendientes:
        rol === 'sucursal'
          ? new Set([
              ...comprobantes.filter((c) => c.tipo === 'FC' && ['doc_pendiente', 'doc_atrasada', 'doc_observada'].includes(calcularSemaforo(c, hoy).etapa)).map((c) => c.id),
              ...pedidosParaSucursal(comprobantes, hoy).map((p) => p.c.id),
            ]).size
          : todos.filter((c) => esperaALaSucursal(c, hoy)).length + (rol === 'auditoria' ? pedidosAbiertos(todos, hoy).length : 0),
      // Lo que hay que hacer: las pendientes al día se ven en Inicio pero no suman acá
      alertas: sectores.reduce((t, s) => t + s.avisos.reduce((u, a) => u + (a.informativo ? 0 : a.facturas.length), 0), 0),
      reclamos: todos.filter((c) => {
        const e = estadoReclamo(c, hoy)
        return e !== null && RECLAMO_PARA_ACTUAR.includes(e)
      }).length,
      // Lo mismo que muestra Revisar: sin las que subió esta persona (las aprueba otra) ni las que está revisando otra
      revisar: todos.filter(
        (c) => !c.pausa && calcularSemaforo(c, hoy).etapa === 'en_revision' && paraRevisar(c, usuario, administradora).length > 0 && !atendidaPorOtra(c, usuario),
      ).length,
      presentar: comprobantes.filter((c) => paraPresentar(c, hoy)).length,
      pedidos: pedidosAbiertos(todos, hoy).length,
      resolver: paraResolver(comprobantes, hoy).length,
    }
  }, [datos, comprobantes, hoy, rol, usuario, administradora])

  return (
    <>
      {/* Fondo oscuro detrás del menú en celulares */}
      {abierto && <div className="fixed inset-0 z-30 bg-noche/50 lg:hidden" onClick={onCerrar} aria-hidden="true" />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-noche text-slate-300 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          abierto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-5 py-4">
          <Marca oscuro />
          <div className="flex items-center gap-1">
            <button type="button" onClick={onCerrar} className="rounded-lg p-1.5 hover:bg-white/10 lg:hidden" aria-label="Cerrar menú">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Quién está usando la plataforma, arriba, con el logo de SVA (el nombre, en hasta dos renglones) */}
        <div className="mx-3 mb-3 flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-esmeralda/20 text-sm font-bold text-esmeralda">
            {usuario.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1 text-sm font-semibold text-white" title={usuario}>
            <div className="line-clamp-2 leading-tight">{usuario}</div>
            <div className="mt-1 truncate text-[11px] font-normal leading-none text-slate-400">
              {fuente.tipo === 'google' && esCuentaAdministradora ? 'Administradora' : NOMBRE_ROL[rol]}
              {rol === 'sucursal' && !vista && ` · ${sucursal}`}
            </div>
          </div>
          <img src={logoSvaClaro} alt="Grupo SVA" className="h-8 w-auto shrink-0" />
        </div>

        {/* Si la pantalla abierta tiene su propio renglón (Gerencia: Saldos, Impacto…), se marca solo ese;
            si no (Cobranzas las ve como solapas de Resumen), se marca el renglón de su grupo */}
        <nav className="scroll-oscuro flex-1 space-y-3 overflow-y-auto px-3 py-2">
          {/* Notificaciones como un renglón más del menú, igual para todos */}
          <Campana onCerrar={onCerrar} />
          {MENUS[rol].map((seccion, n) => {
            // Ajustes va abajo de todo, junto a "Ver como" (en el pie del menú)
            const items = seccion.items.filter((it) => it.ruta !== '/app/ajustes' && (!it.soloAdministradora || administradora) && (!it.noAdministradora || !administradora) && (!it.soloConSucursalPropia || !!sucursalPropia) && (!it.soloConCompanias || veCompanias))
            if (!items.length) return null
            return (
              <div key={seccion.titulo || n}>
                {seccion.titulo && (
                  <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {seccion.titulo}
                  </div>
                )}
                <div className="space-y-1">
                  {items.map(({ ruta, etiqueta: titulo, icono: Icono, contador }) => {
                    const etiqueta = ruta === '/app/mi-sucursal' && sucursalPropia ? `Mi sucursal · ${sucursalPropia}` : titulo
                    return (
                    <NavLink
                      key={ruta}
                      to={ruta}
                      end={ruta === '/app'}
                      onClick={onCerrar}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          // Pedidos es la otra pestaña de Pendientes de sucursales
                          isActive || (ruta !== '/app' && !enElMenu && (grupoDe(pathname) ?? []).includes(ruta)) ? 'bg-marca text-white' : 'hover:bg-white/5 hover:text-white'
                        }`
                      }
                    >
                      <Icono className="h-4 w-4" />
                      <span className="flex-1">{etiqueta}</span>
                      {contador && contadores[contador] > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            contador === 'pendientes' ? 'bg-sem-amarillo text-noche' : contador === 'presentar' ? 'bg-marca text-white' : 'bg-sem-rojo text-white'
                          }`}
                        >
                          {contadores[contador]}
                        </span>
                      )}
                    </NavLink>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        {/* Abajo, solo el manual. En la demo, además, el cambio de vista (en la prueba cada uno entra con su cuenta) */}
        <div className="border-t border-white/10 px-5 py-2.5 text-[12px] text-slate-400">
          {/* Lo de la administradora, abajo de todo: Ajustes y mirar como los demás */}
          {administradora && (
            <Link
              to="/app/ajustes"
              onClick={onCerrar}
              className={`flex items-center gap-2 py-0.5 hover:text-white ${(grupoDe(pathname) ?? []).includes('/app/ajustes') ? 'font-semibold text-white' : ''}`}
            >
              <Settings className="h-4 w-4" />
              Ajustes
            </Link>
          )}
          {fuente.tipo === 'google' && esCuentaAdministradora && <VerComo onElegir={onCerrar} />}
          {/* La administradora no usa el manual ni el soporte (sí los ve cuando mira como otro usuario) */}
          {!(fuente.tipo === 'google' && esCuentaAdministradora && !vista) && (
            <>
              <Link to="/app/manual" onClick={onCerrar} className="flex items-center gap-2 py-0.5 hover:text-white">
                <BookOpen className="h-4 w-4" />
                Manual de uso
              </Link>
              <button type="button" onClick={() => setSoporte(true)} className="flex w-full items-center gap-2 py-0.5 text-left hover:text-white">
                <LifeBuoy className="h-4 w-4" />
                Soporte técnico
              </button>
            </>
          )}
          {soporte && <VentanaSoporte onCerrar={() => setSoporte(false)} />}
          {fuente.tipo !== 'google' && (
            <details className="mt-1">
              <summary className="cursor-pointer select-none py-1 text-[11px] text-slate-500 hover:text-slate-300">Vista de demostración</summary>
              <label className="mt-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Ver como
                <select
                  value={rol}
                  onChange={(e) => setRol(e.target.value as Rol)}
                  className="mt-1 block w-full rounded-lg border border-white/10 bg-noche-claro px-2 py-1.5 text-sm font-medium normal-case tracking-normal text-white"
                >
                  {(['sucursal', 'auditoria', 'gerencia'] as Rol[]).map((r) => (
                    <option key={r} value={r}>
                      {NOMBRE_ROL[r]}
                    </option>
                  ))}
                </select>
              </label>
              {rol === 'sucursal' && (
                <label className="mt-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Mi sucursal
                  <select
                    value={sucursal}
                    onChange={(e) => setSucursal(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-white/10 bg-noche-claro px-2 py-1.5 text-sm font-medium normal-case tracking-normal text-white"
                  >
                    {(datos?.meta.sucursales ?? []).map((s) => (
                      <option key={s.nombre}>{s.nombre}</option>
                    ))}
                  </select>
                </label>
              )}
              {fuente.tipo === 'planilla' && (
                <button type="button" onClick={usarDemo} className="mt-2 block underline hover:text-white">
                  Volver a los datos de ejemplo
                </button>
              )}
            </details>
          )}
          {/* Cerrar sesión: sale de CobroSync. Con Google no cierra la cuenta de Google (el mail y el Drive siguen abiertos);
              en la demo vuelve a elegir usuario */}
          <button
            type="button"
            onClick={() => {
              cerrarSesion()
              if (fuente.tipo !== 'google') navigate('/')
              onCerrar()
            }}
            className="flex w-full items-center gap-2 py-0.5 text-left hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
          {/* Versión y siglas de la autora, discretas al pie del menú (el nombre completo está en el pie de página) */}
          <div className="mt-1.5 border-t border-white/10 pt-1.5 text-[10px] tracking-wide text-slate-500">
            {PRODUCTO} v{VERSION} · {FIRMA}
          </div>
        </div>
      </aside>
    </>
  )
}

/**
 * "Ver como" de la administradora: un renglón más del pie del menú (como Ajustes o Cerrar sesión);
 * al tocarlo se abre la lista hacia arriba para elegir cómo mirar la plataforma.
 */
function VerComo({ onElegir }: { onElegir: () => void }) {
  const { datos, vista, verComo } = useApp()
  const navigate = useNavigate()
  const [abierta, setAbierta] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierta) return
    const fuera = (e: MouseEvent) => !caja.current?.contains(e.target as Node) && setAbierta(false)
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAbierta(false)
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [abierta])

  const opciones: { clave: string; texto: string; vista: Vista | null }[] = [
    { clave: '', texto: 'Mi vista', vista: null },
    { clave: 'auditoria|', texto: 'Cobranzas', vista: { rol: 'auditoria' } },
    { clave: 'gerencia|', texto: 'Gerencia', vista: { rol: 'gerencia' } },
    ...(datos?.meta.sucursales ?? []).flatMap((s) => [
      { clave: `sucursal|${s.nombre}`, texto: `Sucursal · ${s.nombre}`, vista: { rol: 'sucursal' as Rol, sucursal: s.nombre } },
      // La sucursal que además ve los totales de las compañías ("Sucursal + compañías" en Usuarios)
      ...((datos?.meta.conCompanias ?? []).includes(s.nombre)
        ? [{ clave: `sucursal+|${s.nombre}`, texto: `Sucursal · ${s.nombre} + compañías`, vista: { rol: 'sucursal' as Rol, sucursal: s.nombre, veCompanias: true } }]
        : []),
    ]),
  ]
  const actual = vista ? `${vista.rol}${vista.veCompanias ? '+' : ''}|${vista.sucursal ?? ''}` : ''
  const elegida = opciones.find((o) => o.clave === actual)

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={() => setAbierta(!abierta)}
        aria-expanded={abierta}
        className={`flex w-full items-center gap-2 py-0.5 text-left hover:text-white ${vista ? 'text-white' : ''}`}
        title="Ver la plataforma como otro usuario (solo para mirar)"
      >
        <Eye className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          Ver como{vista && <span className="text-amber-300"> · {elegida?.texto}</span>}
        </span>
        <ChevronUp className={`h-3.5 w-3.5 shrink-0 transition-transform ${abierta ? '' : 'rotate-180'}`} />
      </button>
      {abierta && (
        <div className="scroll-oscuro absolute bottom-full left-0 z-10 mb-1 max-h-72 w-full overflow-y-auto rounded-lg border border-white/10 bg-noche-claro py-1 shadow-xl">
          {opciones.map((o) => (
            <button
              key={o.clave}
              type="button"
              onClick={() => {
                setAbierta(false)
                verComo(o.vista)
                navigate('/app')
                onElegir()
              }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] hover:bg-white/10 hover:text-white ${o.clave === actual ? 'font-semibold text-white' : 'text-slate-300'}`}
            >
              <span className="w-3.5 shrink-0">{o.clave === actual && <Check className="h-3.5 w-3.5" />}</span>
              {o.texto}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
