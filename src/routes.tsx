import {
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { LoginVoucher } from './pages/LoginVoucher'
import { Dashboard } from './pages/Dashboard'
import { DefaultLayout } from './components/@core/DefaultLayout'
import { RedirectTo } from './components/@core/RedirectTo'
import { Home } from './pages/Home'
import { Partners } from './pages/Partners'
import {
  PartnerBenefitsRoute,
  PartnerFinancialRoute,
  PartnerOverviewRoute,
  PartnerPage,
  PartnerSettingsRoute,
  PartnerTabFallback,
  PartnerUsersRoute,
} from './pages/partner/PartnerPage'
import { Vouchers } from './pages/Vouchers'
import { Users } from './pages/Users'
import { BrindesPj } from './pages/brindes/BrindesPj'
import { BrindesCasais } from './pages/brindes/BrindesCasais'
import { BrindesFuncionarios } from './pages/brindes/BrindesFuncionarios'
import { Verification } from './pages/Verification'
import UserCreatePage from './pages/UserCreatePage'
import {
  BENEFICIARY_LIST_PRESETS,
  type BeneficiaryListPresetId,
} from './features/beneficiaries/components/beneficiary-list-presets'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionRequirement } from './features/auth/permissions/permission-requirement'
import { loginRedirectTarget } from './features/auth/login-redirect'
import { PARTNERS_READ } from './components/@core/nav-items'

function PermissionsCatalogStatus({ error = false }: { error?: boolean }) {
  const { logout } = useAuth()
  const { retryPermissionsCatalog } = usePermission()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-page p-6">
      <div className="max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
        <h1 className="text-lg font-black text-text-base">
          {error ? 'Não foi possível carregar suas permissões' : 'Carregando permissões'}
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          {error
            ? 'Tente novamente em instantes ou saia e entre de novo.'
            : 'Estamos preparando o acesso seguro à plataforma.'}
        </p>
        {error && (
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={retryPermissionsCatalog}
              className="rounded-2xl bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary-hover cursor-pointer"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-2xl border border-border px-5 py-2 text-sm font-bold text-text-base cursor-pointer"
            >
              Sair
            </button>
          </div>
        )}
      </div>
    </main>
  )
}

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()
  const { isPermissionsCatalogLoading, hasPermissionsCatalogError } = usePermission()
  const location = useLocation()

  if (isInitializing) return null

  if (!isAuthenticated) {
    // Guarda a página pedida: depois do login, o usuário volta para ela.
    return <Navigate to="/login" replace state={{ from: location }} />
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

function RequirePermission({ requirement }: { requirement: PermissionRequirement }) {
  const { can } = usePermission()

  if (!can(requirement)) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}

function LoginRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()
  const { isPermissionsCatalogLoading, hasPermissionsCatalogError } = usePermission()
  const location = useLocation()

  if (isInitializing) return null
  if (isAuthenticated) {
    // Sem vínculo o catálogo nunca chega (403 NO_ACTIVE_MEMBERSHIP): sai do
    // login e deixa o ProtectedRoute mostrar a tela "Conta sem vínculo".
    if (noActiveMembership) {
      return <Navigate to={loginRedirectTarget(location.state)} replace />
    }
    if (isPermissionsCatalogLoading) return <PermissionsCatalogStatus />
    if (hasPermissionsCatalogError) return <PermissionsCatalogStatus error />
    return <Navigate to={loginRedirectTarget(location.state)} replace />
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
          <Route index element={<Home />} />

          {/* Vouchers */}
          <Route element={<RequirePermission requirement="canReadQrCodeAndCode" />}>
            <Route path="vouchers" element={<Vouchers />} />
          </Route>
          <Route element={<RequirePermission requirement="canValidateVouchers" />}>
            <Route path="consultar" element={<Verification />} />
          </Route>

          {/* Brindes (PP-100): uma página por preset. São componentes
              distintos, então trocar entre elas já remonta a lista. */}
          <Route element={<RequirePermission requirement="canManageMasterData" />}>
            <Route path="brindes/pj" element={<BrindesPj />} />
            <Route path="brindes/casais" element={<BrindesCasais />} />
            <Route path="brindes/funcionarios" element={<BrindesFuncionarios />} />
          </Route>

          {/* Parceiros. A lista (GET /establishments) exige canManageMasterData
              na API; o detalhe segue com PARTNERS_READ (mais amplo), pois é
              onde contas de parceiro veem o próprio extrato (PP-51).
              "Benefícios" saiu do menu e da rota (PP-101, decisão do dono do
              produto): o caminho antigo cai na lista de parceiros.
              O detalhe tem uma rota por aba (PP-102); "usuarios" exige
              canManageUsers dentro da própria aba. */}
          <Route element={<RequirePermission requirement="canManageMasterData" />}>
            <Route path="parceiros" element={<Partners />} />
          </Route>
          <Route path="parceiros/beneficios" element={<RedirectTo to="/parceiros" />} />
          <Route element={<RequirePermission requirement={PARTNERS_READ} />}>
            <Route path="parceiros/:partnerId" element={<PartnerPage />}>
              <Route index element={<PartnerOverviewRoute />} />
              <Route path="financeiro" element={<PartnerFinancialRoute />} />
              <Route path="beneficios" element={<PartnerBenefitsRoute />} />
              <Route path="usuarios" element={<PartnerUsersRoute />} />
              <Route path="configuracoes" element={<PartnerSettingsRoute />} />
              <Route path="*" element={<PartnerTabFallback />} />
            </Route>
          </Route>

          {/* Relatórios */}
          <Route element={<RequirePermission requirement="canViewMonthlyHistory" />}>
            <Route path="relatorios" element={<Dashboard />} />
          </Route>

          {/* Administração */}
          <Route element={<RequirePermission requirement="canManageUsers" />}>
            <Route path="usuarios" element={<Users />} />
            <Route path="usuarios/novo" element={<UserCreatePage />} />
            <Route path="usuarios/:userId" element={<UserCreatePage />} />
          </Route>

          {/* Caminhos antigos: redirecionam mantendo query e hash. */}
          <Route path="dashboard" element={<RedirectTo to="/relatorios" />} />
          <Route path="partners" element={<RedirectTo to="/parceiros" />} />
          <Route path="partners/:partnerId" element={<RedirectTo to="/parceiros/:partnerId" />} />
          <Route path="benefits" element={<RedirectTo to="/parceiros" />} />
          <Route path="beneficiaries" element={<LegacyBeneficiariesRedirect />} />
          <Route path="verification" element={<RedirectTo to="/consultar" />} />
          <Route path="users" element={<RedirectTo to="/usuarios" />} />
          <Route path="users/:userId/edit" element={<RedirectTo to="/usuarios/:userId" />} />
          <Route path="create" element={<RedirectTo to="/usuarios/novo" />} />
          <Route path="createuser" element={<RedirectTo to="/usuarios/novo" />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
