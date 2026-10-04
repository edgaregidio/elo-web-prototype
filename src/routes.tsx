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
import { SyncConfig } from './pages/SyncConfig'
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
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Route>
    </Routes>
  )
}
