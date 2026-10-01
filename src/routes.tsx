import { Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom'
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
import { Profiles } from './pages/Profiles'
import { ProfileForm } from './pages/ProfileForm'
import UserCreatePage from './pages/UserCreatePage'
import GavUserPage from './pages/GavUserPage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'

import { usePermission } from './features/auth/hooks/use-permission'
import {
  PERMISSION_CATALOG,
  type PermissionFlag,
} from './features/auth/permissions/permissions.catalog'
import { usePermissionsCatalog } from './features/auth/hooks/use-permissions-catalog'
import {
  canUseRequirement,
  type PermissionRequirement,
} from './features/auth/permissions/permission-requirement'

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
  requirement,
  redirectTo,
}: {
  permission?: PermissionFlag
  requirement?: PermissionRequirement
  redirectTo?: string
}) {
  const { hasPermission, user } = usePermission()
  const permissionsCatalog = usePermissionsCatalog(true)
  const catalog = new Map(
    (permissionsCatalog.data ??
      Object.entries(PERMISSION_CATALOG).map(([name, definition]) => ({
        name: name as PermissionFlag,
        channel: 'web' as const,
        ...definition,
      }))).map((definition) => [definition.name, definition]),
  )
  const resolvedRequirement = requirement ?? permission

  const allowed =
    resolvedRequirement &&
    (typeof resolvedRequirement === 'string'
      ? hasPermission(resolvedRequirement)
      : canUseRequirement(resolvedRequirement, user, catalog))

  if (!allowed) {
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
          <Route
            element={
              <RequirePermission
                requirement={{ any: ['canReadQrCodeAndCode', 'canIssueVouchers'] }}
              />
            }
          >
            <Route path="vouchers" element={<Vouchers />} />
          </Route>
          <Route
            path="profiles"
            element={
              <RequirePagana>
                <Profiles />
              </RequirePagana>
            }
          />
          <Route
            path="profiles/new"
            element={
              <RequirePagana>
                <ProfileForm />
              </RequirePagana>
            }
          />
          <Route
            path="profiles/:id"
            element={
              <RequirePagana>
                <ProfileForm />
              </RequirePagana>
            }
          />
          <Route path="perfis" element={<Navigate to="/profiles" replace />} />
          <Route path="perfis/novo" element={<Navigate to="/profiles/new" replace />} />
          <Route path="perfis/:id" element={<LegacyProfileRedirect />} />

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
            <Route path="users/gav/new" element={<GavUserPage />} />
            <Route path="users/partner/new" element={<UserCreatePage />} />
            <Route path="users/:userId" element={<GavUserPage />} />
            <Route path="users/partner/:userId" element={<UserCreatePage />} />
            <Route path="users/:userId/edit" element={<Navigate to="/users" replace />} />
            <Route path="create" element={<Navigate to="/users/partner/new" replace />} />
            <Route path="createuser" element={<Navigate to="/users/partner/new" replace />} />
            <Route
              path="usuarios/parceiro/novo"
              element={<Navigate to="/users/partner/new" replace />}
            />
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

function RequirePagana({ children }: { children: React.ReactNode }) {
  const { isPagana } = usePermission()
  return isPagana ? children : <Navigate to="/" replace />
}

function LegacyProfileRedirect() {
  const { id } = useParams()
  return <Navigate to={`/profiles/${id}`} replace />
}
