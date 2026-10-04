import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { LoginVoucher } from './pages/LoginVoucher'
import { Dashboard } from './pages/Dashboard'
import { DefaultLayout } from './components/@core/DefaultLayout'
import { Partners } from './pages/Partners'
import { PartnerDetails } from './pages/PartnerDetails'
import { VoucherDetails } from './pages/VoucherDetails'
import { Vouchers } from './pages/Vouchers'
import { Users } from './pages/Users'
import { Beneficiaries } from './pages/Beneficiaries'
import { Benefits } from './pages/Benefits'
import { Verification } from './pages/Verification'
import UserCreatePage from './pages/UserCreatePage'
import { ForcedPasswordChangePage } from './pages/ForcedPasswordChangePage'
import { AccountPage } from './pages/AccountPage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionFlag } from './features/auth/permissions/permissions.catalog'
import { getFirstAllowedRoute } from './features/auth/permissions/first-allowed-route'

/**
 * Rotas do painel que abrem mesmo sem vínculo: `/auth/*` não exige vínculo, e
 * trocar a própria senha continua possível. (Sem data router não há `handle`
 * de rota; a lista fica aqui, junto de quem decide.)
 */
const ROUTES_WITHOUT_MEMBERSHIP: ReadonlySet<string> = new Set(['/conta'])

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership, pendingPasswordChange } = useAuth()
  const { pathname } = useLocation()

  if (isInitializing) return null

  // Troca obrigatória pendente: nenhuma rota do painel abre até trocar ou sair.
  if (pendingPasswordChange) {
    return <Navigate to="/trocar-senha" replace />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // Sessão válida, mas sem vínculo: nenhuma rota do app funciona. Uma tela
  // só, no lugar do layout, em vez do mesmo 403 repetido em cada lista —
  // exceto nas `ROUTES_WITHOUT_MEMBERSHIP`.
  // `/conta/` (barra no fim) é a mesma rota que `/conta`.
  const route = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (noActiveMembership && !ROUTES_WITHOUT_MEMBERSHIP.has(route)) {
    return <NoActiveMembership />
  }

  return <Outlet />
}

/**
 * O layout do painel. Sem vínculo (só alcançável nas rotas que abrem assim,
 * como `/conta`), só a moldura interna: o menu levaria a listas que
 * respondem 403. Mesma árvore: o /auth/me que chega depois e decide "sem
 * vínculo" não remonta o layout nem a página.
 */
function AppLayout() {
  const { noActiveMembership } = useAuth()
  return <DefaultLayout bare={noActiveMembership} />
}

function SmartHomeRedirect() {
  const { hasPermission } = usePermission()
  const target = getFirstAllowedRoute(hasPermission)
  return <Navigate to={target} replace />
}

function RequirePermission({
  permission,
  redirectTo,
}: {
  permission: PermissionFlag
  redirectTo?: string
}) {
  const { hasPermission } = usePermission()

  if (!hasPermission(permission)) {
    const fallback = redirectTo ?? getFirstAllowedRoute(hasPermission)
    return <Navigate to={fallback} replace />
  }

  return <Outlet />
}

function LoginRoute() {
  const { isAuthenticated, isInitializing, pendingPasswordChange } = useAuth()
  const { hasPermission } = usePermission()

  if (isInitializing) return null
  if (pendingPasswordChange) {
    return <Navigate to="/trocar-senha" replace />
  }
  if (isAuthenticated) {
    return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  }

  return <LoginVoucher />
}

function ForcedPasswordChangeRoute() {
  const { isAuthenticated, isInitializing, pendingPasswordChange } = useAuth()
  const { hasPermission } = usePermission()

  if (isInitializing) return null
  if (pendingPasswordChange) return <ForcedPasswordChangePage />
  // Troca concluída: `completePasswordChange` já abriu a sessão.
  if (isAuthenticated) return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  return <Navigate to="/login" replace />
}

export function MainRoutes() {
  return (
    <Routes>
      {/* Rota pública */}
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/trocar-senha" element={<ForcedPasswordChangeRoute />} />

      {/* Rotas protegidas */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<AppLayout />}>
          <Route index element={<SmartHomeRedirect />} />
          {/* Minha conta — todo perfil troca a própria senha (PP-45), com ou sem vínculo */}
          <Route path="conta" element={<AccountPage />} />
          <Route path="vouchers" element={<Vouchers />} />
          <Route path="vouchers/:idOrCode" element={<VoucherDetails />} />

          {/* Dashboard */}
          <Route element={<RequirePermission permission="canViewMonthlyHistory" />}>
            <Route path="dashboard" element={<Dashboard />} />
          </Route>

          {/* Master Data */}
          <Route element={<RequirePermission permission="canManageMasterData" />}>
            <Route path="partners" element={<Partners />} />
            <Route path="partners/:partnerId" element={<PartnerDetails />} />
            <Route path="beneficiaries" element={<Beneficiaries />} />
            <Route path="benefits" element={<Benefits />} />
          </Route>

          {/* Users */}
          <Route element={<RequirePermission permission="canManageUsers" />}>
            <Route path="users" element={<Users />} />
            <Route path="users/:userId/edit" element={<UserCreatePage />} />
            <Route path="create" element={<UserCreatePage />} />
            <Route path="createuser" element={<UserCreatePage />} />
          </Route>

          {/* Verification */}
          <Route element={<RequirePermission permission="canValidateVouchers" />}>
            <Route path="verification" element={<Verification />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
