import type { ReactElement } from 'react'
import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { LoginVoucher } from './pages/LoginVoucher'
import { Dashboard } from './pages/Dashboard'
import { DefaultLayout } from './components/@core/DefaultLayout'
import { Partners } from './pages/Partners'
import { PartnerDetails } from './pages/PartnerDetails'
import { Vouchers } from './pages/Vouchers'
import { Users } from './pages/Users'
import { Beneficiaries } from './pages/Beneficiaries'
import { Benefits } from './pages/Benefits'
import { Verification } from './pages/Verification'
import UserCreatePage from './pages/UserCreatePage'
import { ForcedPasswordChangePage } from './pages/ForcedPasswordChangePage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { AccountPage } from './pages/AccountPage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionFlag } from './features/auth/permissions/permissions.catalog'
import { getFirstAllowedRoute } from './features/auth/permissions/first-allowed-route'

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership, pendingPasswordChange } = useAuth()

  if (isInitializing) return null

  // Troca obrigatória pendente: nenhuma rota do painel abre até trocar ou sair.
  if (pendingPasswordChange) {
    return <Navigate to="/trocar-senha" replace />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // Sessão válida, mas sem vínculo: nenhuma rota do app funciona. Uma tela
  // só, no lugar do layout, em vez do mesmo 403 repetido em cada lista.
  if (noActiveMembership) {
    return <NoActiveMembership />
  }

  return <Outlet />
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

/**
 * Páginas públicas de redefinição (PP-45 parte 2). Com troca obrigatória
 * pendente, a troca vem primeiro — mesma regra de `LoginRoute`. Com sessão
 * aberta, não abrem: o link pode ser de OUTRA conta, e concluir a
 * redefinição aqui não diria de quem é a sessão em memória (o confirm não
 * devolve o usuário). Quem está logado troca a senha em `/conta`.
 */
function PasswordResetRoute({ children }: { children: ReactElement }) {
  const { isAuthenticated, isInitializing, pendingPasswordChange } = useAuth()
  const { hasPermission } = usePermission()
  if (isInitializing) return null
  if (pendingPasswordChange) return <Navigate to="/trocar-senha" replace />
  if (isAuthenticated) return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  return children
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
      <Route path="/esqueci-senha" element={<PasswordResetRoute><ForgotPasswordPage /></PasswordResetRoute>} />
      <Route path="/redefinir-senha/:token" element={<PasswordResetRoute><ResetPasswordPage /></PasswordResetRoute>} />
      <Route path="/trocar-senha" element={<ForcedPasswordChangeRoute />} />

      {/* Rotas protegidas */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DefaultLayout />}>
          <Route index element={<SmartHomeRedirect />} />
          <Route path="vouchers" element={<Vouchers />} />

          {/* Minha conta — todo perfil troca a própria senha (PP-45) */}
          <Route path="conta" element={<AccountPage />} />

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
