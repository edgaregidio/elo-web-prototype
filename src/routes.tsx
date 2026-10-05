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
  allowsClassificationFilter,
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

/**
 * Página de brindes que um link antigo de `/beneficiaries` descreveria. O
 * filtro de classificação da lista antiga só casava PJ, então ele sozinho
 * (sem `kind`) também é um link de PJ. Quem é funcionário e quem é PJ vem dos
 * presets, não de literais repetidos aqui.
 *
 * Um link SEM `kind` e SEM `classification` (o `/beneficiaries` nu, que a
 * lista antiga abria em "Todos" — casais + PJ juntos) cai em PJ, não em
 * Casais: a fila "a classificar" é o destino mais acionável agora que a
 * lista não é mais única, e um operador de PJ com o link nos favoritos não
 * pode cair numa lista onde a busca por uma PJ sempre volta vazia.
 */
function legacyPresetFor(kind: string | null, classification: string | null) {
  const { funcionarios } = BENEFICIARY_LIST_PRESETS
  if (kind === 'COUPLE') return BENEFICIARY_LIST_PRESETS.casais
  // `fixed.classification`, não `classificationFilter`: aqui a pergunta é
  // "este link descreve a página de Funcionários?" (classificação FIXA da
  // página), não "este valor é um filtro opcional válido" — Funcionários não
  // tem filtro opcional (`classificationFilter: null`), então
  // `allowsClassificationFilter` sempre diria não.
  const fixedAsStrings: readonly string[] | undefined = funcionarios.fixed.classification
  return classification && fixedAsStrings?.includes(classification)
    ? funcionarios
    : BENEFICIARY_LIST_PRESETS.pj
}

/**
 * `/beneficiaries` era a lista única; hoje `kind`/`classification` são do
 * preset de cada página de brindes. Um link antigo cai na página que o filtro
 * dele descreveria, levando o resto da query (busca, ordenação...) — MENOS
 * `page`: a paginação da lista antiga foi contada sobre um conjunto diferente
 * (outro filtro, ou casais+PJ somados em "Todos"), então não corresponde a
 * nada na lista de destino. `classification` só segue adiante quando é um
 * valor do filtro opcional do preset de destino; nas demais páginas o preset
 * já a fixa.
 */
function LegacyBeneficiariesRedirect() {
  const [searchParams] = useSearchParams()
  const kind = searchParams.get('kind')
  const classification = searchParams.get('classification')
  const preset = legacyPresetFor(kind, classification)
  const path = preset.path

  const next = new URLSearchParams(searchParams)
  next.delete('kind')
  next.delete('classification')
  next.delete('page')
  if (allowsClassificationFilter(preset, classification)) {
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
            {/* Brindes (PP-100): uma página por preset. São componentes
                distintos, então trocar entre elas já remonta a lista. */}
            <Route path="brindes/pj" element={<BrindesPj />} />
            <Route path="brindes/casais" element={<BrindesCasais />} />
            <Route path="brindes/funcionarios" element={<BrindesFuncionarios />} />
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
