import {
  Routes,
  Route,
  Navigate,
  Outlet,
  useSearchParams,
  useLocation,
  useParams,
} from 'react-router-dom'
import { LoginVoucher } from './pages/LoginVoucher'
import { Dashboard } from './pages/Dashboard'
import { DefaultLayout } from './components/@core/DefaultLayout'
import { Partners } from './pages/Partners'
import { PartnerDetails } from './pages/PartnerDetails'
import { VoucherDetails } from './pages/VoucherDetails'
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
import { ForcedPasswordChangePage } from './pages/ForcedPasswordChangePage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { AccountPage } from './pages/AccountPage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'
import {
  SignedInResetNotice,
  type OpenSessionKind,
} from './features/auth/components/SignedInResetNotice'
import { readResetToken } from './features/auth/password-reset'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionFlag } from './features/auth/permissions/permissions.catalog'
import { getFirstAllowedRoute } from './features/auth/permissions/first-allowed-route'

/**
 * Troca obrigatória pendente: nenhuma rota abre — painel, login, esqueci a
 * senha — até trocar ou sair. Envolve tudo menos `/trocar-senha`, para onde
 * manda, e o link de redefinição do e-mail, que não pode sumir em silêncio.
 */
function PendingPasswordChangeGate() {
  const { isInitializing, pendingPasswordChange } = useAuth()

  if (isInitializing) return null
  if (pendingPasswordChange) return <Navigate to="/trocar-senha" replace />

  return <Outlet />
}

function ProtectedRoute() {
  const { isAuthenticated, isInitializing } = useAuth()

  if (isInitializing) return null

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
  return <DefaultLayout bare={noActiveMembership} />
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

/**
 * Páginas só para quem não está logado (`/login`, `/esqueci-senha`): com
 * sessão, vão ao painel — quem está logado troca a senha em `/conta`. Ficam
 * dentro de `PendingPasswordChangeGate`: aqui nunca há troca pendente.
 */
function PublicOnlyRoute() {
  const { isAuthenticated, isInitializing } = useAuth()
  const { hasPermission } = usePermission()
  if (isInitializing) return null
  if (isAuthenticated) return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  return <Outlet />
}

/**
 * `/redefinir-senha#<token>` (link do e-mail). Com sessão aberta não abre: o
 * link pode ser de OUTRA conta, e concluir a redefinição aqui não diria de
 * quem é a sessão em memória. O link não some em silêncio: a tela diz o que
 * está aberto e oferece sair; o token segue no fragmento. Contam como sessão
 * aberta a troca obrigatória pendente (redefinir por cima dela cairia de novo
 * em /trocar-senha). Uma sessão guardada que a restauração não confirmou NÃO
 * conta: não há sessão na tela, e o storage pode ser de outra aba.
 */
function ResetPasswordRoute() {
  const { isAuthenticated, isInitializing, pendingPasswordChange } = useAuth()
  const { hasPermission } = usePermission()
  const location = useLocation()
  if (isInitializing) return null
  const kind: OpenSessionKind | null = isAuthenticated
    ? 'session'
    : pendingPasswordChange
      ? 'pending'
      : null
  if (!kind) return <ResetPasswordPage />
  if (readResetToken(location)) return <SignedInResetNotice kind={kind} />
  // Sem token no link não há o que preservar: nada de oferecer "Sair".
  if (kind === 'pending') return <Navigate to="/trocar-senha" replace />
  return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
}

/**
 * Link antigo, com o token no caminho (`/redefinir-senha/<token>`, e-mails
 * enviados antes de `PASSWORD_RESET_URL` terminar em `#`): troca o endereço
 * (`replace`, sem nova entrada no histórico) pelo formato com o token no
 * fragmento, que a página lê.
 */
function LegacyResetLink() {
  const { token = '' } = useParams()
  return <Navigate to={{ pathname: '/redefinir-senha', hash: token }} replace />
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

/**
 * Uma instância da página por contexto: outro usuário, ou edição × criação
 * (cada caminho de criação conta como um contexto), remonta o formulário do
 * zero — sem reset manual de estado dentro dela.
 */
export function UserFormRoute() {
  const { userId } = useParams()
  const { pathname } = useLocation()
  return <UserCreatePage key={userId ? `user:${userId}` : `new:${pathname}`} />
}

export function MainRoutes() {
  return (
    <Routes>
      <Route path="/trocar-senha" element={<ForcedPasswordChangeRoute />} />

      {/* Link do e-mail: fora do gate da troca obrigatória, para o link não
          sumir num redirecionamento — com uma troca pendente em memória,
          `ResetPasswordRoute` mostra o aviso e oferece sair antes de redefinir. */}
      <Route path="/redefinir-senha" element={<ResetPasswordRoute />} />
      <Route path="/redefinir-senha/:token" element={<LegacyResetLink />} />

      <Route element={<PendingPasswordChangeGate />}>
        {/* Rotas públicas */}
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginVoucher />} />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
        </Route>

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
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Route>
    </Routes>
  )
}
