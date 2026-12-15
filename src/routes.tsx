import { lazy, Suspense, type ReactNode } from 'react'
import {
  Routes,
  Route,
  Navigate,
  Outlet,
  matchPath,
  useLocation,
  useNavigate,
  useSearchParams,
  useParams,
} from 'react-router-dom'
import { LoginVoucher } from './pages/LoginVoucher'
import { Structure } from './pages/Structure'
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
import { VoucherDetails } from './pages/VoucherDetails'
import { Vouchers } from './pages/Vouchers'
import { Users } from './pages/Users'
import { BrindesPj } from './pages/brindes/BrindesPj'
import { BrindesCasais } from './pages/brindes/BrindesCasais'
import { BrindesFuncionarios } from './pages/brindes/BrindesFuncionarios'
import { Verification } from './pages/Verification'
import { DetailedStatement } from './pages/DetailedStatement'
import { MonthlyClosing } from './pages/MonthlyClosing'
import { StatementWindows } from './pages/StatementWindows'
import { TseReplay } from './pages/TseReplay'
import { PartnerAccount } from './pages/PartnerAccount'
import { StatementDetailPage } from './pages/StatementDetailPage'
import { FinanceQueue } from './pages/FinanceQueue'
import { UserPage } from './pages/user/UserPage'
import { stripTabSuffix } from './pages/user/user-page-utils'
import { AuditPage } from './pages/admin/AuditPage'
import { ExceptionsPage } from './pages/admin/ExceptionsPage'
import { ExceptionDetailPage } from './pages/admin/ExceptionDetailPage'
import {
  allowsClassificationFilter,
  legacyPresetFor,
} from './features/beneficiaries/components/beneficiary-list-presets'
import { SyncConfig } from './pages/SyncConfig'
import { ForcedPasswordChangePage } from './pages/ForcedPasswordChangePage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { UserPanelLayout } from './pages/panel/UserPanelLayout'
import { OverviewSection } from './pages/panel/OverviewSection'
import { SecuritySection } from './pages/panel/SecuritySection'
import { PersonalDataSection } from './pages/panel/PersonalDataSection'
import { AvatarSection } from './pages/panel/AvatarSection'
import { AppearanceSettingsSection } from './pages/panel/AppearanceSettingsSection'
import { Notifications } from './pages/Notifications'
import { EmailVerificationPage } from './pages/EmailVerificationPage'
import { useAuth } from './features/auth/context/use-auth'
import { NoActiveMembership } from './features/auth/components/NoActiveMembership'
import {
  SignedInResetNotice,
  type OpenSessionKind,
} from './features/auth/components/SignedInResetNotice'
import { readResetToken } from './features/auth/password-reset'

import { usePermission } from './features/auth/hooks/use-permission'
import type { PermissionRequirement } from './features/auth/permissions/permission-requirement'
import { loginRedirectTarget } from './features/auth/login-redirect'
import { Profiles } from './pages/Profiles'
import { GrantRequests } from './pages/GrantRequests'
import { ProfileForm } from './pages/ProfileForm'
import GavUserPage from './pages/GavUserPage'
import { useQuery } from '@tanstack/react-query'
import { queryKeys } from './lib/query/query-keys'
import { getUser } from './features/users/api/users-api'
import { getFirstAllowedRoute, PARTNER_HOME } from './features/auth/permissions/first-allowed-route'
import { usePartnerArea } from './features/auth/permissions/use-partner-area'
import { env } from '../config/env'
import { PartnerHome } from './pages/parceiro/PartnerHome'
import { Equipe } from './pages/parceiro/Equipe'
import { EquipeDetalhe } from './pages/parceiro/EquipeDetalhe'
import { EquipeNovo } from './pages/parceiro/EquipeNovo'
import { PartnerPlaceholder } from './pages/parceiro/PartnerPlaceholder'
import { Validar } from './pages/parceiro/Validar'
import { ValidarLote } from './pages/parceiro/ValidarLote'
import { Consultar } from './pages/parceiro/Consultar'
import { Extratos } from './pages/parceiro/Extratos'
import { ExtratoDetalhe } from './pages/parceiro/ExtratoDetalhe'
import { Hoje } from './pages/parceiro/Hoje'
import { PARTNER_ROUTES } from './features/partner/partner-routes'
import { RestrictedCard } from './features/partner/components/RestrictedCard'
import { requirementForPath } from './features/auth/permissions/route-permissions'
import { PARTNERS_LIST, PARTNERS_READ } from './components/@core/nav-items'
import { COMPANY_PARAM, PERIOD_PARAM, UNIT_PARAM } from './features/context/context-params'

// Relatórios carrega sob demanda (PP-106): a camada de gráficos (visx) fica
// fora do bundle inicial.
const ReportsPage = lazy(() => import('./pages/reports/ReportsPage'))

function ReportsFallback() {
  return (
    <p role="status" className="p-6 text-sm font-bold text-text-muted">
      Carregando relatórios...
    </p>
  )
}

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
        <h1 className="text-lg font-semibold text-text-base">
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
  const location = useLocation()

  if (isInitializing) return null

  if (!isAuthenticated) {
    // Guarda a página pedida: depois do login, o usuário volta para ela.
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}

/**
 * Em volta das rotas que exigem vínculo E o catálogo de permissões. Sessão
 * válida, mas sem vínculo: a API responde 403 em toda rota fora de `/auth/*`,
 * então uma tela só explica, em vez do mesmo 403 repetido em cada lista.
 * `/conta` fica fora deste gate (e do `ProtectedRoute` original não bastava:
 * ela não exige vínculo nem o catálogo, então os dois ficariam presos
 * "carregando" pra sempre com `canManageMasterData`/`canReviewStatements`
 * nunca pedidos). A ordem importa: sem vínculo o catálogo nunca chega (403
 * NO_ACTIVE_MEMBERSHIP, desligado em `usePermission`), então o `noActiveMembership`
 * decide primeiro, antes de olhar o estado do catálogo.
 */
function RequireMembership() {
  const { noActiveMembership } = useAuth()
  const { isPermissionsCatalogLoading, hasPermissionsCatalogError } = usePermission()

  if (noActiveMembership) return <NoActiveMembership />
  if (isPermissionsCatalogLoading) return <PermissionsCatalogStatus />
  if (hasPermissionsCatalogError) return <PermissionsCatalogStatus error />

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
/**
 * `/parceiros/beneficios` e `/benefits` (PP-101): a tela de Benefícios saiu,
 * caem na lista de Parceiros. `<Navigate>` puro (em vez de `RedirectTo`,
 * achado 6 do round 2) evita levar os filtros da tela antiga (`segment`,
 * `q`, `page`), mas também descartava `empresa`/`periodo`/`sala` — um
 * bookmark ou link compartilhado com esses parâmetros abriria numa aba nova
 * sem a empresa escolhida (PP-101, revisão #88, achado 6 do round 3).
 * Mantém só os parâmetros de contexto de trabalho.
 */
function LegacyBenefitsRedirect() {
  const [searchParams] = useSearchParams()
  const next = new URLSearchParams()
  for (const param of [COMPANY_PARAM, PERIOD_PARAM, UNIT_PARAM]) {
    for (const value of searchParams.getAll(param)) next.append(param, value)
  }
  const search = next.toString()
  return <Navigate to={search ? `/parceiros?${search}` : '/parceiros'} replace />
}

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

export function RequirePermission({
  requirement,
  redirectTo,
  fallback,
}: {
  requirement: PermissionRequirement
  redirectTo?: string
  /** Sem a permissão, mostra isto no lugar de redirecionar (PP-535). */
  fallback?: ReactNode
}) {
  // `RequireMembership`, por fora de toda rota que usa isto, já segura o
  // render até o catálogo carregar (e mostra o erro com "Tentar de novo"):
  // aqui `can` nunca vê o catálogo em loading/erro.
  const { can } = usePermission()
  if (!can(requirement)) {
    if (fallback !== undefined) return <>{fallback}</>
    return <Navigate to={redirectTo ?? '/'} replace />
  }

  return <Outlet />
}

/**
 * Conta central (sem estabelecimento) × conta de parceiro. Para uma flag
 * compartilhada pelos dois lados (`canManageUsers`) que só faz sentido do
 * lado central — a lista de Solicitações viria sempre vazia para um
 * parceiro — e não cabe no `PermissionRequirement` de `RequirePermission`.
 */
function RequireCentral() {
  const { isCentral } = usePermission()
  if (!isCentral) return <Navigate to="/" replace />
  return <Outlet />
}

/**
 * Área do parceiro (`/parceiro/*`, PP-526): só conta de estabelecimento. Uma
 * conta central que digita o endereço volta para `/`, a Início dela. Mesmo
 * sinal (`isCentral`) de `RequireCentral`.
 */
function RequireEstablishment() {
  const { isCentral } = usePermission()
  if (isCentral) return <Navigate to="/" replace />
  return <Outlet />
}

/**
 * Em volta das rotas do painel central. Com a área do parceiro ligada
 * (`usePartnerArea`), uma conta de estabelecimento não abre nenhuma delas —
 * nem a Início `/` — e cai em `/parceiro`. Flag desligada, ou conta central:
 * passa direto, sem mudar nada. O detalhe de um voucher tem par na área do
 * parceiro: o endereço vai para ele, sem perder o voucher (PP-828).
 */
function CentralArea() {
  const partnerArea = usePartnerArea()
  const { pathname, search, hash } = useLocation()
  if (partnerArea) {
    const isVoucherDetail = matchPath('/vouchers/:idOrCode', pathname)
    const target = isVoucherDetail ? `${PARTNER_HOME}${pathname}${search}${hash}` : PARTNER_HOME
    return <Navigate to={target} replace />
  }
  return <Outlet />
}

/**
 * Páginas só para quem não está logado (`/login`, `/esqueci-senha`): com
 * sessão, volta para a página pedida antes do login (`loginRedirectTarget`)
 * — sem uma pedida, cai em `/`, que já é a Início de qualquer perfil. Ficam
 * dentro de `PendingPasswordChangeGate`: aqui nunca há troca pendente.
 */
function PublicOnlyRoute() {
  const { isAuthenticated, isInitializing, noActiveMembership } = useAuth()
  const { isPermissionsCatalogLoading, hasPermissionsCatalogError } = usePermission()
  const location = useLocation()

  if (isInitializing) return null

  if (isAuthenticated) {
    // Sem vínculo o catálogo nunca chega (403 NO_ACTIVE_MEMBERSHIP): sai do
    // login e deixa o ProtectedRoute/RequireMembership mostrar a tela
    // "Conta sem vínculo", em vez de ficar presa "carregando" pra sempre.
    if (noActiveMembership) {
      return <Navigate to={loginRedirectTarget(location.state)} replace />
    }
    if (isPermissionsCatalogLoading) return <PermissionsCatalogStatus />
    if (hasPermissionsCatalogError) return <PermissionsCatalogStatus error />
    return <Navigate to={loginRedirectTarget(location.state)} replace />
  }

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
  const partnerArea = usePartnerArea()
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
  return <Navigate to={getFirstAllowedRoute(hasPermission, { partnerArea })} replace />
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
  const partnerArea = usePartnerArea()

  if (isInitializing) return null
  if (pendingPasswordChange) return <ForcedPasswordChangePage />
  // Troca concluída: `completePasswordChange` já abriu a sessão.
  if (isAuthenticated) {
    return <Navigate to={getFirstAllowedRoute(hasPermission, { partnerArea })} replace />
  }
  return <Navigate to="/login" replace />
}

/**
 * Uma instância da página por contexto: outro usuário, ou edição × criação
 * (cada caminho de criação conta como um contexto), remonta o formulário do
 * zero — sem reset manual de estado dentro dela. Trocar de ABA (`/senha`,
 * Tarefa 5; as que as Tarefas 6-8 acrescentam) não é trocar de contexto —
 * `stripTabSuffix` (a mesma função que `UserPage` usa para montar o `to`
 * absoluto das `NavLink`) tira o sufixo de aba antes de compor a `key`,
 * senão cada clique numa aba remontaria `UserPage` do zero e apagaria o que
 * o operador já tinha digitado nas outras abas.
 */
export function UserFormRoute() {
  const { userId } = useParams()
  const { pathname } = useLocation()
  return <UserPage key={userId ? `user:${userId}` : `new:${stripTabSuffix(pathname)}`} />
}

/**
 * Remonta ao trocar de parceiro sem desmontar (a busca global leva de
 * `/parceiros/A` direto a `/parceiros/B`, mesma rota): sem a `key`, o rascunho
 * de edição (Configurações) e os modais de extrato de A (`statementToApprove`...,
 * aba Financeiro) continuam valendo na tela de B, e salvar manda o valor de A
 * para B. A `key` na página remonta também a aba do `Outlet`.
 */
function PartnerPageRoute() {
  const { partnerId } = useParams()
  return <PartnerPage key={partnerId} />
}

/**
 * Uma conta de estabelecimento abre no formulário de parceiro, uma central no
 * GAV: o formulário certo vem da própria conta, não de quem digitou a URL.
 */
function UserDetailRoute() {
  const { userId = '' } = useParams()
  const query = useQuery({
    queryKey: queryKeys.users.detail(userId),
    queryFn: () => getUser(userId),
  })
  if (query.isPending) return <p role="status">Carregando usuário...</p>
  // Só sem dados: uma releitura que falha (ex.: depois de uma resposta
  // perdida, PP-203) não troca o formulário aberto, com as edições, pelo erro.
  if (query.isError && !query.data) return <p role="alert">Não foi possível carregar o usuário.</p>
  return (query.data.establishment?.id ?? query.data.establishmentId) ? (
    <UserFormRoute />
  ) : (
    <GavUserPage />
  )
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

      {/* Link de validação do e-mail (PP-248): público e fora do gate da troca
          obrigatória — vale com ou sem sessão, e com uma troca pendente o
          link não pode sumir num redirecionamento. Validar não troca
          credencial nem sessão, então não há o aviso de "sessão aberta" do
          link de senha. */}
      <Route path="/validar-email" element={<EmailVerificationPage />} />

      <Route element={<PendingPasswordChangeGate />}>
        {/* Rotas públicas */}
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginVoucher />} />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
        </Route>

        {/* Rotas protegidas */}
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<AppLayout />}>
            {/* Meu painel — todo perfil troca a própria senha (PP-45/PP-258),
                com ou sem vínculo. `/conta` é o endereço antigo (PP-45):
                redireciona pra Segurança, onde a troca de senha mora agora. */}
            <Route path="meu-painel" element={<UserPanelLayout />}>
              <Route index element={<OverviewSection />} />
              <Route path="seguranca" element={<SecuritySection />} />
              <Route path="dados" element={<PersonalDataSection />} />
              <Route path="avatar" element={<AvatarSection />} />
              <Route path="aparencia" element={<AppearanceSettingsSection />} />
            </Route>
            <Route path="conta" element={<Navigate to="/meu-painel/seguranca" replace />} />
            {/* Caixa de notificações (PP-91) — todo perfil, com ou sem vínculo,
                sem gate de permissão: a API autentica e não exige flag. */}
            <Route path="notificacoes" element={<Notifications />} />
            <Route element={<RequireMembership />}>
              {/* Área do parceiro (PP-526): só registrada com VITE_PARTNER_WEB
                  ligada — desligada, `/parceiro` nem existe. */}
              {env.partnerWeb && (
                <Route path="parceiro" element={<RequireEstablishment />}>
                  <Route index element={<PartnerHome />} />
                  {/* PP-535: sem a flag, o cartão de acesso restrito no lugar
                      do redirecionamento. As telas são placeholders até os
                      cards seguintes. */}
                  {PARTNER_ROUTES.map((route) => (
                    <Route
                      key={route.path}
                      element={
                        <RequirePermission
                          requirement={route.requirement}
                          fallback={<RestrictedCard description={route.restrictedDescription} />}
                        />
                      }
                    >
                      <Route
                        path={route.path.slice('/parceiro/'.length)}
                        element={
                          route.path === '/parceiro/validar' ? (
                            <Validar />
                          ) : route.path === '/parceiro/validar/lote' ? (
                            <ValidarLote />
                          ) : route.path === '/parceiro/extratos' ? (
                            <Extratos />
                          ) : route.path === '/parceiro/hoje' ? (
                            <Hoje />
                          ) : route.path === '/parceiro/consultar' ? (
                            <Consultar />
                          ) : route.path === '/parceiro/equipe' ? (
                            <Equipe />
                          ) : (
                            <PartnerPlaceholder title={route.menu.label} />
                          )
                        }
                      />
                    </Route>
                  ))}
                  {/* Cadastro e detalhe de operador (PP-647/PP-729): guarda da equipe. */}
                  <Route
                    element={
                      <RequirePermission
                        requirement="canManageUsers"
                        fallback={
                          <RestrictedCard description="A gestão da equipe não está liberada para a sua conta." />
                        }
                      />
                    }
                  >
                    <Route path="equipe/novo" element={<EquipeNovo />} />
                    <Route path="equipe/:id" element={<EquipeDetalhe />} />
                  </Route>
                  {/* Detalhe de um extrato (PP-573): a mesma guarda da lista. */}
                  <Route
                    element={
                      <RequirePermission
                        requirement="canViewPartnerStatementPage"
                        fallback={
                          <RestrictedCard description="Os extratos do estabelecimento não estão liberados para a sua conta." />
                        }
                      />
                    }
                  >
                    <Route path="extratos/:id" element={<ExtratoDetalhe />} />
                  </Route>
                  {/* Detalhe de um voucher do estabelecimento (PP-543). Abre a partir de
                      "Hoje" e também pelo endereço central `/vouchers/:id` (PP-828). */}
                  <Route
                    element={
                      <RequirePermission
                        requirement="canReadQrCodeAndCode"
                        fallback={
                          <RestrictedCard description="A consulta de vouchers não está liberada para a sua conta." />
                        }
                      />
                    }
                  >
                    <Route path="vouchers/:id" element={<VoucherDetails partnerScope />} />
                  </Route>
                  {/* Subcaminho desconhecido volta para o início da área. Também
                      faz `/parceiro/*` casar uma rota: sem sessão, o
                      `ProtectedRoute` guarda o `from` (o `*` de fora não guarda). */}
                  <Route path="*" element={<Navigate to={PARTNER_HOME} replace />} />
                </Route>
              )}

              {/* Painel central: com a área do parceiro ligada, uma conta de
                  estabelecimento cai em /parceiro, ou no detalhe do voucher lá
                  quando abriu /vouchers/:idOrCode (`CentralArea`). */}
              <Route element={<CentralArea />}>
                <Route index element={<Home />} />

                {/* Vouchers */}
                <Route element={<RequirePermission requirement="canReadQrCodeAndCode" />}>
                  <Route path="vouchers" element={<Vouchers />} />
                  <Route path="vouchers/:idOrCode" element={<VoucherDetails />} />
                </Route>
                <Route element={<RequirePermission requirement="canValidateVouchers" />}>
                  <Route path="consultar" element={<Verification />} />
                </Route>

                {/* Estrutura (PP-107) */}
                <Route element={<RequirePermission requirement="canViewCompanyStructure" />}>
                  <Route path="estrutura" element={<Structure />} />
                </Route>

                {/* Perfis (contas internas Pagana) */}
                <Route element={<RequirePermission requirement={{ pagana: true }} />}>
                  <Route path="perfis" element={<Profiles />} />
                  <Route path="perfis/novo" element={<ProfileForm />} />
                  <Route path="perfis/:id" element={<ProfileForm />} />
                </Route>

                {/* Sincronização com o TSE (PP-345): recorte global (superadmin
                  Pagana COM a flag) OU política (`canConfigureCompanySync` +
                  leitura da estrutura) — o requisito mora em ROUTE_PERMISSIONS,
                  o mesmo que o menu usa. `allOf: []` nunca libera. */}
                <Route
                  element={
                    <RequirePermission
                      requirement={requirementForPath('/sync-config') ?? { allOf: [] }}
                    />
                  }
                >
                  <Route path="sync-config" element={<SyncConfig />} />
                </Route>

                {/* Reenviar do TSE por chave (PP-344): superadmin Pagana COM a flag —
                  a API exige as duas, como em /sync-config. Fora de
                  ROUTE_PERMISSIONS de propósito: nunca é tela de pouso. */}
                <Route element={<RequirePermission requirement={{ pagana: true }} />}>
                  <Route element={<RequirePermission requirement="canReplayTseRecords" />}>
                    <Route path="sincronizacao/reenviar-tse" element={<TseReplay />} />
                  </Route>
                </Route>

                {/* Auditoria e exceções (PP-108) */}
                <Route
                  element={<RequirePermission requirement={requirementForPath('/auditoria')!} />}
                >
                  <Route path="auditoria" element={<AuditPage />} />
                </Route>
                <Route
                  element={<RequirePermission requirement={requirementForPath('/excecoes')!} />}
                >
                  <Route path="excecoes" element={<ExceptionsPage />} />
                  <Route path="excecoes/:id" element={<ExceptionDetailPage />} />
                </Route>

                {/* Brindes (PP-100): uma página por preset. São componentes
                  distintos, então trocar entre elas já remonta a lista. */}
                <Route element={<RequirePermission requirement="canManageMasterData" />}>
                  <Route path="brindes/pj" element={<BrindesPj />} />
                  <Route path="brindes/casais" element={<BrindesCasais />} />
                  <Route path="brindes/funcionarios" element={<BrindesFuncionarios />} />
                  <Route path="beneficiaries" element={<LegacyBeneficiariesRedirect />} />
                </Route>

                {/* Parceiros. A lista (GET /establishments) exige canManageMasterData
                  na API; o detalhe segue com PARTNERS_READ, que também aceita
                  canReviewStatements (FINANCEIRO) — o único outro flag que
                  GET /establishments/:id aceita no backend (nav-items.ts).
                  "Benefícios" saiu do menu e da rota (PP-101, decisão do dono do
                  produto): o caminho antigo cai na lista de parceiros. */}
                <Route element={<RequirePermission requirement={PARTNERS_LIST} />}>
                  <Route path="parceiros" element={<Partners />} />
                </Route>
                {/* `<Navigate>` puro, não `RedirectTo` (PP-101, revisão #88,
                  achado 6 do round 2): mudou de ENTIDADE, não só de caminho —
                  `RedirectTo` preserva a query, e os filtros da tela antiga de
                  Benefícios (`segment`, `q`, `page`) colidem com os de Parceiros
                  (`segment` aqui é do PARCEIRO, não do benefício), produzindo
                  uma lista filtrada que o usuário não pediu. */}
                <Route path="parceiros/beneficios" element={<LegacyBenefitsRedirect />} />
                <Route element={<RequirePermission requirement={PARTNERS_READ} />}>
                  {/* Uma rota por aba (PP-102); "usuarios" exige canManageUsers
                    dentro da própria aba. */}
                  <Route path="parceiros/:partnerId" element={<PartnerPageRoute />}>
                    <Route index element={<PartnerOverviewRoute />} />
                    <Route path="financeiro" element={<PartnerFinancialRoute />} />
                    <Route path="beneficios" element={<PartnerBenefitsRoute />} />
                    <Route path="usuarios" element={<PartnerUsersRoute />} />
                    <Route path="configuracoes" element={<PartnerSettingsRoute />} />
                    <Route path="*" element={<PartnerTabFallback />} />
                  </Route>
                </Route>

                {/* Solicitações de permissão temporária: só conta central (a
                  lista viria sempre vazia para um parceiro). */}
                <Route element={<RequirePermission requirement="canManageUsers" />}>
                  <Route element={<RequireCentral />}>
                    <Route path="solicitacoes" element={<GrantRequests />} />
                  </Route>
                </Route>

                {/* Relatórios */}
                <Route element={<RequirePermission requirement="canViewMonthlyHistory" />}>
                  <Route
                    path="relatorios"
                    element={
                      <Suspense fallback={<ReportsFallback />}>
                        <ReportsPage />
                      </Suspense>
                    }
                  />
                </Route>

                {/* Extrato detalhado (PP-72) */}
                <Route element={<RequirePermission requirement="canViewDetailedStatement" />}>
                  <Route path="financeiro/detalhado" element={<DetailedStatement />} />
                </Route>

                {/* Fechamento mensal (PP-73). Mesma flag que a rota de lote da API
                  exige — a tela não inventa um gate próprio. */}
                <Route element={<RequirePermission requirement="canReviewStatements" />}>
                  {/* Fila financeira (PP-428 parte C): abas por status, filtros de
                    parceiro/período/empresa e seleção múltipla com contagem/soma. */}
                  <Route path="financeiro" element={<FinanceQueue />} />
                  <Route path="financeiro/fechamento" element={<MonthlyClosing />} />
                  {/* Conta do parceiro (PP-142). A mesma flag do fechamento: quem revisa
                    extratos é quem lê e ajusta a conta. */}
                  <Route
                    path="financeiro/parceiros/:partnerId/conta"
                    element={<PartnerAccount />}
                  />
                  {/* Página do extrato (PP-428 parte B): as ações do ciclo (iniciar
                    análise, aprovar, rejeitar, pagar) que eram só do popover
                    "Gestão da Fatura" da aba Financeiro do parceiro. */}
                  <Route
                    path="financeiro/extratos/:establishmentId/:period"
                    element={<StatementDetailPage />}
                  />
                </Route>

                {/* Janelas de fechamento dos parceiros (PP-68). Flag própria, a mesma de
                  todas as rotas de `/statement-windows` (PP-138): o Financeiro troca o
                  dia sem `canManageMasterData`. */}
                <Route element={<RequirePermission requirement="canManageStatementWindows" />}>
                  <Route path="financeiro/janelas" element={<StatementWindows />} />
                </Route>

                {/* Administração */}
                <Route element={<RequirePermission requirement="canManageUsers" />}>
                  <Route path="usuarios" element={<Users />} />
                  {/* Mesmo gate do botão "Novo usuário GAV": canManageUsers é flag de
                    parceiro também, e um admin de parceiro não cria conta central. */}
                  <Route element={<RequirePermission requirement="canManageMasterData" />}>
                    <Route path="usuarios/gav/novo" element={<GavUserPage />} />
                  </Route>
                  <Route path="usuarios/novo/*" element={<UserFormRoute />} />
                  <Route path="usuarios/:userId/*" element={<UserDetailRoute />} />
                </Route>

                {/* Caminhos antigos: redirecionam mantendo query e hash. */}
                {/* O Dashboard antigo saiu (PP-106): o resumo do mês mora no Início. */}
                <Route path="dashboard" element={<RedirectTo to="/" />} />
                <Route path="partners" element={<RedirectTo to="/parceiros" />} />
                <Route
                  path="partners/:partnerId"
                  element={<RedirectTo to="/parceiros/:partnerId" />}
                />
                {/* Mesmo motivo do redirect de parceiros/beneficios acima: entidade
                  diferente, `<Navigate>` puro em vez de `RedirectTo`. */}
                <Route path="benefits" element={<LegacyBenefitsRedirect />} />
                <Route path="verification" element={<RedirectTo to="/consultar" />} />
                <Route path="users" element={<RedirectTo to="/usuarios" />} />
                <Route path="users/:userId" element={<RedirectTo to="/usuarios/:userId" />} />
                <Route path="users/:userId/edit" element={<RedirectTo to="/usuarios/:userId" />} />
                <Route path="users/gav/new" element={<RedirectTo to="/usuarios/gav/novo" />} />
                <Route path="users/partner/new" element={<RedirectTo to="/usuarios/novo" />} />
                <Route
                  path="users/partner/:userId"
                  element={<RedirectTo to="/usuarios/:userId" />}
                />
                <Route path="create" element={<RedirectTo to="/usuarios/novo" />} />
                <Route path="createuser" element={<RedirectTo to="/usuarios/novo" />} />
                <Route path="profiles" element={<RedirectTo to="/perfis" />} />
                <Route path="profiles/new" element={<RedirectTo to="/perfis/novo" />} />
                <Route path="profiles/:id" element={<RedirectTo to="/perfis/:id" />} />
                <Route path="grant-requests" element={<RedirectTo to="/solicitacoes" />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Route>
      </Route>
    </Routes>
  )
}
