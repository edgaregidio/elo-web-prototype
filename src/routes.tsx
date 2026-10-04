import { Routes, Route, Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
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
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionFlag } from './features/auth/permissions/permissions.catalog'

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()

  if (isInitializing) return null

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

function getFirstAllowedRoute(hasPermission: (p: PermissionFlag) => boolean): string {
  if (hasPermission('canViewMonthlyHistory')) return '/dashboard'
  if (hasPermission('canValidateVouchers')) return '/verification'
  if (hasPermission('canManageMasterData')) return '/partners'
  if (hasPermission('canManageUsers')) return '/users'
  return '/vouchers'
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
  const { isAuthenticated, isInitializing } = useAuth()
  const { hasPermission } = usePermission()

  if (isInitializing) return null
  if (isAuthenticated) {
    return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  }

  return <LoginVoucher />
}

/**
 * Uma instância da página por contexto: outro usuário, ou edição × criação
 * (cada caminho de criação conta como um contexto), remonta o formulário do
 * zero — sem reset manual de estado dentro dela.
 */
export function UserFormRoute() {
  const { userId } = useParams()
  const { pathname } = useLocation()
  const { user, hasPermission } = usePermission()
  // Na criação, o parceiro padrão vem do perfil do operador: se o perfil
  // chegar (ou mudar) depois, a página remonta com o padrão certo.
  const creationContext = `${pathname}:${hasPermission('canManageMasterData')}:${user?.establishment?.id ?? user?.establishmentId ?? ''}`
  return <UserCreatePage key={userId ? `user:${userId}` : `new:${creationContext}`} />
}

export function MainRoutes() {
  return (
    <Routes>
      {/* Rota pública */}
      <Route path="/login" element={<LoginRoute />} />

      {/* Rotas protegidas */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DefaultLayout />}>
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
            <Route path="users/:userId/edit" element={<UserFormRoute />} />
            <Route path="create" element={<UserFormRoute />} />
            <Route path="createuser" element={<UserFormRoute />} />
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
