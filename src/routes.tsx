import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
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
import { SyncConfig } from './pages/SyncConfig'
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

/**
 * Guarda de rota: sem permissão (a flag pedida e, com `requirePagana`, ser
 * superadmin Pagana), cai na primeira rota permitida — a tela nem monta.
 */
type RequirePermissionProps = { redirectTo?: string } & (
  | { permission: PermissionFlag; requirePagana?: boolean }
  // Sem flag, só como rota de superadmin: um guarda sem nenhuma das duas não
  // compila (liberaria todo usuário autenticado).
  | { permission?: undefined; requirePagana: true }
)

function RequirePermission({
  permission,
  requirePagana = false,
  redirectTo,
}: RequirePermissionProps) {
  const { hasPermission, canAccess } = usePermission()

  if (!canAccess({ permission, requirePagana })) {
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
            <Route path="users/:userId/edit" element={<UserCreatePage />} />
            <Route path="create" element={<UserCreatePage />} />
            <Route path="createuser" element={<UserCreatePage />} />
          </Route>

          {/* Superadmin Pagana */}
          <Route element={<RequirePermission requirePagana />}>
            <Route path="sync-config" element={<SyncConfig />} />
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
