import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { LoginVoucher } from './pages/LoginVoucher'
import { Dashboard } from './pages/Dashboard'
import { DefaultLayout } from './components/@core/DefaultLayout'
import { Partners } from './pages/Partners'
import { PartnerDetails } from './pages/PartnerDetails'
import { Vouchers } from './pages/Vouchers'
import { Users } from './pages/Users'
import { BrindesPj } from './pages/brindes/BrindesPj'
import { BrindesCasais } from './pages/brindes/BrindesCasais'
import { BrindesFuncionarios } from './pages/brindes/BrindesFuncionarios'
import { Benefits } from './pages/Benefits'
import { Verification } from './pages/Verification'
import UserCreatePage from './pages/UserCreatePage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionRequirement } from './features/auth/permissions/permission-requirement'
import { ROUTE_PERMISSIONS } from './features/auth/permissions/route-permissions'

function PermissionsCatalogStatus({ error = false }: { error?: boolean }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page p-6">
      <div className="max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
        <h1 className="text-lg font-black text-text-base">
          {error ? 'Não foi possível carregar suas permissões' : 'Carregando permissões'}
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          {error
            ? 'Atualize a página ou tente novamente em instantes.'
            : 'Estamos preparando o acesso seguro à plataforma.'}
        </p>
      </div>
    </main>
  )
}

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()
  const { isPermissionsCatalogLoading, hasPermissionsCatalogError } = usePermission()

  if (isInitializing) return null

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // Sessão válida, mas sem vínculo: nenhuma rota do app funciona. Uma tela
  // só, no lugar do layout, em vez do mesmo 403 repetido em cada lista.
  if (noActiveMembership) {
    return <NoActiveMembership />
  }

  if (isPermissionsCatalogLoading) return <PermissionsCatalogStatus />
  if (hasPermissionsCatalogError) return <PermissionsCatalogStatus error />

  return <Outlet />
}

function getFirstAllowedRoute(can: (requirement: PermissionRequirement) => boolean): string {
  return ROUTE_PERMISSIONS.find((entry) => can(entry.requirement))?.path ?? '/login'
}

function SmartHomeRedirect() {
  const { can } = usePermission()
  const target = getFirstAllowedRoute(can)
  return <Navigate to={target} replace />
}

function RequirePermission({
  requirement,
  redirectTo,
}: {
  requirement: PermissionRequirement
  redirectTo?: string
}) {
  const { can } = usePermission()

  if (!can(requirement)) {
    const fallback = redirectTo ?? getFirstAllowedRoute(can)
    return <Navigate to={fallback} replace />
  }

  return <Outlet />
}

function LoginRoute() {
  const { isAuthenticated, isInitializing } = useAuth()
  const { can, isPermissionsCatalogLoading, hasPermissionsCatalogError } = usePermission()

  if (isInitializing) return null
  if (isAuthenticated) {
    if (isPermissionsCatalogLoading) return <PermissionsCatalogStatus />
    if (hasPermissionsCatalogError) return <PermissionsCatalogStatus error />
    const target = getFirstAllowedRoute(can)
    if (target === '/login') return <PermissionsCatalogStatus />
    return <Navigate to={target} replace />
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
          <Route element={<RequirePermission requirement="canReadQrCodeAndCode" />}>
            <Route path="vouchers" element={<Vouchers />} />
          </Route>

          {/* Dashboard */}
          <Route element={<RequirePermission requirement="canViewMonthlyHistory" />}>
            <Route path="dashboard" element={<Dashboard />} />
          </Route>

          {/* Master Data */}
          <Route
            element={
              <RequirePermission
                requirement={{
                  any: [
                    'canManageMasterData',
                    'canReviewStatements',
                    'canViewPartnerStatementPage',
                  ],
                }}
              />
            }
          >
            <Route path="partners" element={<Partners />} />
            <Route path="partners/:partnerId" element={<PartnerDetails />} />
          </Route>
          <Route element={<RequirePermission requirement="canManageMasterData" />}>
            {/* Brindes (PP-100): uma página por preset. O `key` por rota
                faz a troca entre elas remontar a lista com estado novo. */}
            <Route path="brindes/pj" element={<BrindesPj key="pj" />} />
            <Route path="brindes/casais" element={<BrindesCasais key="casais" />} />
            <Route
              path="brindes/funcionarios"
              element={<BrindesFuncionarios key="funcionarios" />}
            />
            <Route path="beneficiaries" element={<Navigate to="/brindes/casais" replace />} />
            <Route path="benefits" element={<Benefits />} />
          </Route>

          {/* Users */}
          <Route element={<RequirePermission requirement="canManageUsers" />}>
            <Route path="users" element={<Users />} />
            <Route path="users/:userId/edit" element={<UserCreatePage />} />
            <Route path="create" element={<UserCreatePage />} />
            <Route path="createuser" element={<UserCreatePage />} />
          </Route>

          {/* Verification */}
          <Route element={<RequirePermission requirement="canValidateVouchers" />}>
            <Route path="verification" element={<Verification />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
