import type { ReactElement } from 'react'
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
import { AuthPageShell } from './features/auth/components/AuthPageShell'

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

function ProtectedRoute({ allowWithoutMembership = false }: { allowWithoutMembership?: boolean }) {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()

  if (isInitializing) return null

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // Sessão válida, mas sem vínculo: nenhuma rota do app funciona. Uma tela
  // só, no lugar do layout, em vez do mesmo 403 repetido em cada lista —
  // exceto nas rotas marcadas `allowWithoutMembership` (`/auth/*` não exige
  // vínculo: trocar a própria senha continua possível).
  if (noActiveMembership && !allowWithoutMembership) {
    return <NoActiveMembership />
  }

  return <Outlet />
}

/**
 * Layout de `/conta`: o de sempre; sem vínculo, só a moldura interna (o menu
 * levaria a listas que respondem 403). Mesma árvore: o /auth/me que chega
 * depois e decide "sem vínculo" não remonta a página.
 */
function AccountLayout() {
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
 * Páginas públicas de redefinição (PP-45 parte 2). Com sessão aberta, não
 * abrem: o link pode ser de OUTRA conta, e concluir a redefinição aqui não
 * diria de quem é a sessão em memória (o confirm não devolve o usuário).
 * - `/esqueci-senha`: quem está logado troca a senha em `/conta` → painel.
 * - `/redefinir-senha#<token>` (link do e-mail): o link não pode sumir em
 *   silêncio — a tela diz quem está conectado e oferece sair; o token segue
 *   no fragmento e a página abre assim que a sessão acaba.
 */
function PasswordResetRoute({
  children,
  whenSignedIn,
}: {
  children: ReactElement
  whenSignedIn: 'redirect' | 'offerSignOut'
}) {
  const { isAuthenticated, isInitializing, pendingPasswordChange, restoreFailed } = useAuth()
  const { hasPermission } = usePermission()
  const location = useLocation()
  if (isInitializing) return null
  if (whenSignedIn === 'offerSignOut') {
    // Contam como sessão aberta: a troca obrigatória pendente (sessão
    // restrita, em memória — redefinir por cima dela e voltar ao login cairia
    // de novo em /trocar-senha) e a sessão guardada que a restauração não
    // conseguiu confirmar (tokens no storage, sem usuário). O aviso oferece
    // sair, o que descarta a pendente e limpa o storage.
    if (!isAuthenticated && !pendingPasswordChange && !restoreFailed) return children
    // Sem token no link não há o que preservar: nada de oferecer "Sair".
    if (location.hash.length > 1) return <SignedInResetNotice />
    if (pendingPasswordChange) return <Navigate to="/trocar-senha" replace />
    if (!isAuthenticated) return children
    return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  }
  // 'redirect' (`/esqueci-senha`) fica dentro de `PendingPasswordChangeGate`:
  // aqui nunca há troca pendente.
  if (isAuthenticated) return <Navigate to={getFirstAllowedRoute(hasPermission)} replace />
  return children
}

function SignedInResetNotice() {
  const { user, logout, pendingPasswordChange, cancelPasswordChange } = useAuth()
  // Só a troca pendente (em memória): descarta-a e NÃO toca o storage, que
  // pode ser a sessão viva de outra aba. Com sessão desta aba (ou guardada sem
  // confirmação), sai de verdade.
  const signOut = !user && pendingPasswordChange ? cancelPasswordChange : logout
  const { hasPermission } = usePermission()
  // Primeiro valor não vazio (string vazia não identifica ninguém).
  const who = [user?.login, user?.email, user?.name].find((value) => value?.trim()) ?? 'outra conta'
  const message = user
    ? `Você está conectado como ${who}. Saia para usar este link de redefinição.`
    : pendingPasswordChange
      ? 'Há uma troca de senha obrigatória em andamento nesta aba. Saia para usar este link de redefinição.'
      : 'Há uma sessão guardada neste navegador que não pôde ser confirmada. Saia para usar este link de redefinição.'
  const back = user
    ? { to: getFirstAllowedRoute(hasPermission), label: 'Voltar ao painel' }
    : pendingPasswordChange
      ? { to: '/trocar-senha', label: 'Voltar à troca de senha' }
      : { to: '/login', label: 'Voltar ao login' }
  return (
    <AuthPageShell title="Redefinir senha">
      <div role="alert" className="flex flex-col gap-6">
        <p className="font-semibold text-text-base">{message}</p>
        <button
          type="button"
          onClick={signOut}
          className="w-full bg-primary hover:bg-primary-hover text-white h-16 rounded-xl font-bold text-lg cursor-pointer"
        >
          Sair e redefinir a senha
        </button>
        <Link
          to={back.to}
          replace
          className="self-center text-sm font-bold text-text-muted hover:text-primary"
        >
          {back.label}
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
          `PasswordResetRoute` mostra o aviso e oferece sair antes de redefinir. */}
      <Route
        path="/redefinir-senha"
        element={
          <PasswordResetRoute whenSignedIn="offerSignOut">
            <ResetPasswordPage />
          </PasswordResetRoute>
        }
      />
      <Route path="/redefinir-senha/:token" element={<LegacyResetLink />} />

      <Route element={<PendingPasswordChangeGate />}>
        {/* Rota pública */}
        <Route path="/login" element={<LoginRoute />} />
        <Route
          path="/esqueci-senha"
          element={
            <PasswordResetRoute whenSignedIn="redirect">
              <ForgotPasswordPage />
            </PasswordResetRoute>
          }
        />

        {/* Minha conta — todo perfil troca a própria senha (PP-45), com ou sem vínculo */}
        <Route element={<ProtectedRoute allowWithoutMembership />}>
          <Route path="/conta" element={<AccountLayout />}>
            <Route index element={<AccountPage />} />
          </Route>
        </Route>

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
