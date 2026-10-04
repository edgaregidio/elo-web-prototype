import { Routes, Route, Navigate, Outlet, Link, useLocation, useParams } from 'react-router-dom'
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
import { ForcedPasswordChangePage } from './pages/ForcedPasswordChangePage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { AccountPage } from './pages/AccountPage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'
import { AuthPageShell, AuthSubmitButton } from './features/auth/components/AuthPageShell'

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

/**
 * Rotas do painel que abrem mesmo sem vínculo: `/auth/*` não exige vínculo, e
 * trocar a própria senha continua possível. (Sem data router não há `handle`
 * de rota; a lista fica aqui, junto de quem decide.)
 */
const ROUTES_WITHOUT_MEMBERSHIP: ReadonlySet<string> = new Set(['/conta'])

function ProtectedRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()
  const { pathname } = useLocation()

  if (isInitializing) return null

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // Sessão válida, mas sem vínculo: nenhuma rota do app funciona. Uma tela
  // só, no lugar do layout, em vez do mesmo 403 repetido em cada lista —
  // exceto nas `ROUTES_WITHOUT_MEMBERSHIP`.
  if (noActiveMembership && !ROUTES_WITHOUT_MEMBERSHIP.has(pathname)) {
    return <NoActiveMembership />
  }

  return <Outlet />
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
 * `/esqueci-senha` (PP-45 parte 2): quem está logado troca a senha em
 * `/conta` → painel. Fica dentro de `PendingPasswordChangeGate`: aqui nunca
 * há troca pendente.
 */
function ForgotPasswordRoute() {
  const { isAuthenticated, isInitializing } = useAuth()
  const { hasPermission } = usePermission()
  if (isInitializing) return null
  if (isAuthenticated) return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  return <ForgotPasswordPage />
}

/** O que há nesta aba que impede redefinir pelo link. */
type OpenSessionKind = 'session' | 'pending' | 'unconfirmed'

/**
 * `/redefinir-senha#<token>` (link do e-mail). Com sessão aberta não abre: o
 * link pode ser de OUTRA conta, e concluir a redefinição aqui não diria de
 * quem é a sessão em memória. O link não some em silêncio: a tela diz o que
 * está aberto e oferece sair; o token segue no fragmento. Contam como sessão
 * aberta a troca obrigatória pendente (redefinir por cima dela cairia de novo
 * em /trocar-senha) e a sessão guardada que a restauração não confirmou.
 */
function ResetPasswordRoute() {
  const { isAuthenticated, isInitializing, pendingPasswordChange, restoreFailed } = useAuth()
  const { hasPermission } = usePermission()
  const location = useLocation()
  if (isInitializing) return null
  const kind: OpenSessionKind | null = isAuthenticated
    ? 'session'
    : pendingPasswordChange
      ? 'pending'
      : restoreFailed
        ? 'unconfirmed'
        : null
  if (!kind) return <ResetPasswordPage />
  if (location.hash.length > 1) return <SignedInResetNotice kind={kind} />
  // Sem token no link não há o que preservar: nada de oferecer "Sair".
  if (kind === 'pending') return <Navigate to="/trocar-senha" replace />
  if (kind === 'session') return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  return <ResetPasswordPage />
}

function SignedInResetNotice({ kind }: { kind: OpenSessionKind }) {
  const { user, logout, cancelPasswordChange, dismissUnconfirmedSession } = useAuth()
  const { hasPermission } = usePermission()
  // Primeiro valor não vazio (string vazia não identifica ninguém).
  const who = [user?.login, user?.email, user?.name].find((value) => value?.trim()) ?? 'outra conta'
  // Sair só apaga o storage com a sessão desta aba. A troca pendente vive em
  // memória, e a sessão não confirmada pode ser a sessão viva de outra aba:
  // nos dois casos, o storage fica.
  const notice = {
    session: {
      message: `Você está conectado como ${who}.`,
      signOut: logout,
      back: { to: getFirstAllowedRoute(hasPermission), label: 'Voltar ao painel' },
    },
    pending: {
      message: 'Há uma troca de senha obrigatória em andamento nesta aba.',
      signOut: cancelPasswordChange,
      back: { to: '/trocar-senha', label: 'Voltar à troca de senha' },
    },
    unconfirmed: {
      message: 'Há uma sessão guardada neste navegador que não pôde ser confirmada.',
      signOut: dismissUnconfirmedSession,
      back: { to: '/login', label: 'Voltar ao login' },
    },
  }[kind]
  return (
    <AuthPageShell title="Redefinir senha">
      <div role="alert" className="flex flex-col gap-6">
        <p className="font-semibold text-text-base">
          {notice.message} Saia para usar este link de redefinição.
        </p>
        <AuthSubmitButton type="button" onClick={notice.signOut}>
          Sair e redefinir a senha
        </AuthSubmitButton>
        <Link
          to={notice.back.to}
          replace
          className="self-center text-sm font-bold text-text-muted hover:text-primary"
        >
          {notice.back.label}
        </Link>
      </div>
    </AuthPageShell>
  )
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
        {/* Rota pública */}
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/esqueci-senha" element={<ForgotPasswordRoute />} />

        {/* Rotas protegidas */}
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<AppLayout />}>
            <Route index element={<SmartHomeRedirect />} />
            {/* Minha conta — todo perfil troca a própria senha (PP-45), com ou sem vínculo */}
            <Route path="conta" element={<AccountPage />} />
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

            {/* Verification */}
            <Route element={<RequirePermission permission="canValidateVouchers" />}>
              <Route path="verification" element={<Verification />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Route>
    </Routes>
  )
}
