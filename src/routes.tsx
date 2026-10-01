import { Routes, Route, Navigate, Outlet, useSearchParams } from 'react-router-dom'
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
import {
  BENEFICIARY_LIST_PRESETS,
  type BeneficiaryListPresetId,
} from './features/beneficiaries/components/beneficiary-list-presets'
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

const BRINDES_PATHS: Record<BeneficiaryListPresetId, string> = {
  pj: '/brindes/pj',
  casais: '/brindes/casais',
  funcionarios: '/brindes/funcionarios',
}

const presetAllows = (allowed: readonly string[] | null | undefined, value: string) =>
  allowed?.some((c) => c === value) ?? false

/**
 * Página de brindes que um link antigo de `/beneficiaries` descreveria. O
 * filtro de classificação da lista antiga só casava PJ, então ele sozinho
 * (sem `kind`) também é um link de PJ. Quem é funcionário e quem é PJ vem dos
 * presets, não de literais repetidos aqui.
 */
function legacyPresetFor(kind: string | null, classification: string | null) {
  const { funcionarios } = BENEFICIARY_LIST_PRESETS
  const company = kind === 'COMPANY' || (kind === null && !!classification)
  if (!company) return BENEFICIARY_LIST_PRESETS.casais
  return classification && presetAllows(funcionarios.fixed.classification, classification)
    ? funcionarios
    : BENEFICIARY_LIST_PRESETS.pj
}

/**
 * `/beneficiaries` era a lista única; hoje `kind`/`classification` são do
 * preset de cada página de brindes. Um link antigo cai na página que o filtro
 * dele descreveria, levando o resto da query (busca, ordenação, página...).
 * `classification` só segue adiante quando é um valor do filtro opcional do
 * preset de destino; nas demais páginas o preset já a fixa.
 */
function LegacyBeneficiariesRedirect() {
  const [searchParams] = useSearchParams()
  const kind = searchParams.get('kind')
  const classification = searchParams.get('classification')
  const preset = legacyPresetFor(kind, classification)
  const path = BRINDES_PATHS[preset.id]

  const next = new URLSearchParams(searchParams)
  next.delete('kind')
  next.delete('classification')
  if (classification && presetAllows(preset.classificationFilter, classification)) {
    next.set('classification', classification)
  }
  const search = next.toString()
  return <Navigate to={search ? `${path}?${search}` : path} replace />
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

          {/* Dashboard */}
          <Route element={<RequirePermission permission="canViewMonthlyHistory" />}>
            <Route path="dashboard" element={<Dashboard />} />
          </Route>

          {/* Master Data */}
          <Route element={<RequirePermission permission="canManageMasterData" />}>
            <Route path="partners" element={<Partners />} />
            <Route path="partners/:partnerId" element={<PartnerDetails />} />
            {/* Brindes (PP-100): uma página por preset. O `key` por rota
                faz a troca entre elas remontar a lista com estado novo. */}
            <Route path="brindes/pj" element={<BrindesPj key="pj" />} />
            <Route path="brindes/casais" element={<BrindesCasais key="casais" />} />
            <Route
              path="brindes/funcionarios"
              element={<BrindesFuncionarios key="funcionarios" />}
            />
            <Route path="beneficiaries" element={<LegacyBeneficiariesRedirect />} />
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
