import BandejaNotificaciones from './components/Notificaciones'
import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { INICIO_ROL, SoloParaMirar, useApp } from './context/AppContext'
import type { Rol } from './domain/tipos'
import Ajustes from './pages/Ajustes'
import Correos from './pages/Correos'
import Ingresos from './pages/Ingresos'
import EnPausa from './pages/EnPausa'
import Avisos from './pages/Avisos'
import Companias from './pages/Companias'
import ControlDiario from './pages/ControlDiario'
import Impacto from './pages/Impacto'
import Ingreso from './pages/Ingreso'
import Manual from './pages/Manual'
import Pedidos from './pages/Pedidos'
import MisFacturas from './pages/MisFacturas'
import MiSucursal from './pages/MiSucursal'
import Pendientes from './pages/Pendientes'
import Presentar from './pages/Presentar'
import Revisar from './pages/Revisar'
import DatosCompanias from './pages/DatosCompanias'
import RankingSucursales from './pages/RankingSucursales'
import Reclamos from './pages/Reclamos'
import Resumen from './pages/Resumen'
import Saldos from './pages/Saldos'
import Siniestros from './pages/Siniestros'
import UsarPlanilla from './pages/UsarPlanilla'

/** Si el rol activo no tiene acceso a una pantalla, lo lleva a su inicio. */
function SoloPara({ roles, children }: { roles: Rol[]; children: ReactNode }) {
  const { rol } = useApp()
  return roles.includes(rol) ? children : <Navigate to={INICIO_ROL[rol]} replace />
}

const OFICINA: Rol[] = ['auditoria', 'gerencia']
const oficina = (pagina: ReactNode) => <SoloPara roles={OFICINA}>{pagina}</SoloPara>
const auditoria = (pagina: ReactNode) => <SoloPara roles={['auditoria']}>{pagina}</SoloPara>

/** Ajustes (plazos, compañías y planilla): solo la administradora, en su propia vista. */
function SoloAdministradora({ children }: { children: ReactNode }) {
  const { rol, administradora } = useApp()
  return administradora ? children : <Navigate to={INICIO_ROL[rol]} replace />
}

/**
 * Resumen, Saldos y Detalle de facturas: la oficina y la sucursal "Sucursal + compañías"
 * (para esa sucursal, todo el grupo y solo para mirar).
 */
function ControlCompanias({ children }: { children: ReactNode }) {
  const { rol, veCompanias } = useApp()
  if (rol === 'sucursal') return veCompanias ? <SoloParaMirar>{children}</SoloParaMirar> : <Navigate to={INICIO_ROL[rol]} replace />
  return OFICINA.includes(rol) ? children : <Navigate to={INICIO_ROL[rol]} replace />
}
const companias = (pagina: ReactNode) => <ControlCompanias>{pagina}</ControlCompanias>

/** Cada rol entra a su propia pantalla de inicio. */
function Inicio() {
  const { rol } = useApp()
  if (rol === 'gerencia') return <Resumen />
  if (rol === 'sucursal') return <MisFacturas />
  return <Avisos />
}

export default function App() {
  return (
    <Routes>
      {/* Pantalla de inicio: en la demo se elige el usuario; con Google se pasa directo a /app */}
      <Route path="/" element={<Ingreso />} />
      {/* El manual de uso reemplaza a la presentación del producto */}
      <Route path="/manual" element={<Manual suelto />} />
      <Route path="/presentacion" element={<Navigate to="/manual" replace />} />
      <Route path="/app" element={<AppLayout />}>
        <Route index element={<Inicio />} />
        <Route path="resumen" element={companias(<Resumen />)} />
        <Route path="pendientes" element={oficina(<Pendientes />)} />
        <Route path="reclamos" element={oficina(<Reclamos />)} />
        <Route path="control-diario" element={companias(<ControlDiario />)} />
        <Route path="sucursales" element={oficina(<RankingSucursales />)} />
        <Route path="impacto" element={oficina(<Impacto />)} />
        <Route path="saldos" element={companias(<Saldos />)} />
        <Route path="companias" element={<SoloAdministradora><Companias /></SoloAdministradora>} />
        <Route path="planilla" element={<SoloAdministradora><UsarPlanilla /></SoloAdministradora>} />
        <Route path="ajustes" element={<SoloAdministradora><Ajustes /></SoloAdministradora>} />
        <Route path="correos" element={<SoloAdministradora><Correos /></SoloAdministradora>} />
        <Route path="revisar" element={auditoria(<Revisar />)} />
        <Route path="datos-companias" element={auditoria(<DatosCompanias />)} />
        <Route path="presentar" element={auditoria(<Presentar />)} />
        <Route path="ingresos" element={auditoria(<Ingresos />)} />
        <Route path="en-pausa" element={auditoria(<EnPausa />)} />
        <Route path="pedidos" element={auditoria(<Pedidos />)} />
        <Route path="siniestros" element={<Siniestros />} />
        <Route path="mi-sucursal" element={<MiSucursal />} />
        {/* "Para resolver" quedó dentro de Mis facturas (tarjetas de rechazos y por vencer) */}
        <Route path="resolver" element={<Navigate to="/app" replace />} />
        <Route path="notificaciones" element={<BandejaNotificaciones />} />
        <Route path="manual" element={<Manual />} />
      </Route>
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  )
}
