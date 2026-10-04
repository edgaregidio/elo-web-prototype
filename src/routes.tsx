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

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, pendingPasswordChange } = useAuth()

  if (isInitializing) return null

  // Troca obrigatória pendente: nenhuma rota do painel abre até trocar ou sair.
  if (pendingPasswordChange) {
    return <Navigate to="/trocar-senha" replace />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

/**
 * Em volta das rotas que exigem vínculo. Sessão válida, mas sem vínculo: a API
 * responde 403 em toda rota fora de `/auth/*`, então uma tela só explica, em
 * vez do mesmo 403 repetido em cada lista. `/conta` fica fora deste layout:
 * trocar a própria senha não exige vínculo.
 */
function RequireMembership() {
  const { noActiveMembership } = useAuth()
  return noActiveMembership ? <NoActiveMembership /> : <Outlet />
}

/**
 * O layout do painel. Sem vínculo (só alcançável nas rotas que abrem assim,
 * como `/conta`), só a moldura interna: o menu levaria a listas que
 * respondem 403. Mesma árvore: o /auth/me que chega depois e decide "sem
 * vínculo" não remonta o layout nem a página.
 */
function AppLayout() {
  const { noActiveMembership } = useAuth()
  const { pathname } = useLocation()
  // "Voltar" só na `/conta`: nas outras rotas sem vínculo, `/` é a mesma tela.
  const onAccount = pathname.replace(/\/+$/, '') === '/conta'
  return <DefaultLayout bare={noActiveMembership} backLink={noActiveMembership && onAccount} />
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
          {/* Minha conta — todo perfil troca a própria senha (PP-45), com ou sem vínculo */}
          <Route path="conta" element={<AccountPage />} />
          <Route element={<RequireMembership />}>
            <Route index element={<SmartHomeRedirect />} />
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
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
