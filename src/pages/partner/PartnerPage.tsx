import { useQuery } from '@tanstack/react-query'
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
} from 'react-router-dom'
import { AlertTriangle, Building2 } from 'lucide-react'
import { Can } from '../../features/auth/components/Can'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { accountPath } from '../../features/account/account'
import { PARTNERS_LIST } from '../../components/@core/nav-items'
import { getEstablishment } from '../../features/establishments/api/establishments-api'
import type { Establishment } from '../../features/establishments/types/establishment.types'
import { partnerBasePath } from '../../features/partners/partner-paths'
import { PartnerOverviewTab } from '../../features/partners/overview/PartnerOverviewTab'
import { PartnerFinancialTab } from '../../features/partners/financial/PartnerFinancialTab'
import { PartnerBenefitsTab } from '../../features/partners/benefits/PartnerBenefitsTab'
import { PartnerUsersTab } from '../../features/partners/users/PartnerUsersTab'
import { PartnerSettingsPanel } from '../../features/partners/settings/PartnerSettingsPanel'
import { PageHeader } from '../../components/@core/PageHeader'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'

/** Query que atravessa as abas: a empresa do contexto e o período (PP-98). */
const SHARED_PARAMS = ['empresa', 'periodo'] as const

function sharedSearch(search: string): string {
  const current = new URLSearchParams(search)
  const next = new URLSearchParams()
  for (const key of SHARED_PARAMS) {
    const value = current.get(key)
    if (value !== null) next.set(key, value)
  }
  const query = next.toString()
  return query ? `?${query}` : ''
}

interface PartnerOutletContext {
  establishment: Establishment
  onStatusChanged: (nextActive: boolean) => void
}

/**
 * Página do parceiro (PP-102): cabeçalho com os dados do TSE, barra de abas
 * (uma rota por aba) e a aba atual no `Outlet`. O parceiro fica no cache
 * `establishments.detail`, que as abas (ex.: o modal de pagamento) reutilizam.
 */
export function PartnerPage() {
  const { can } = usePermission()
  const { partnerId = '' } = useParams<{ partnerId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  // A lista de parceiros exige PARTNERS_LIST (PP-101); contas sem a
  // permissão (ex.: Financeiro, parceiro) voltam para o Início em vez de
  // um /parceiros que a rota vai redirecionar de qualquer forma.
  const canOpenPartnersList = can(PARTNERS_LIST)
  // Sem `?empresa` (PP-101, revisão #88, achado 7 do round 2):
  // `WorkContextProvider` restaura a empresa validada da sessão numa
  // navegação sem o parâmetro, como já faz para os breadcrumbs abaixo —
  // repassar a query crua daqui contraria o contrato de `contextHref`.
  const partnersListDestination = canOpenPartnersList ? '/parceiros' : '/'

  const establishmentQuery = useQuery({
    queryKey: queryKeys.establishments.detail(partnerId),
    queryFn: () => getEstablishment(partnerId),
    enabled: Boolean(partnerId),
  })

  // Sem PARTNERS_LIST o crumb fica só texto, mesmo padrão do
  // "Vouchers" em Verification.tsx (PP-98). `PageHeader` nunca transforma o
  // último item em link (é sempre a página atual): sem o item final
  // "Parceiro", "Parceiros" perderia o `to` nas trilhas de carregamento/erro,
  // embora a página já esteja em `/parceiros/:id`.
  const partnersCrumb = { label: 'Parceiros', to: canOpenPartnersList ? '/parceiros' : undefined }
  const provisionalBreadcrumb = [{ label: 'Início', to: '/' }, partnersCrumb, { label: 'Parceiro' }]

  if (establishmentQuery.isPending) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader breadcrumb={provisionalBreadcrumb} title="Parceiro" />
        <p className="p-10 text-center font-bold text-text-muted">Carregando parceiro...</p>
      </div>
    )
  }

  if (establishmentQuery.error instanceof ApiError && establishmentQuery.error.status === 404) {
    return <Navigate to={partnersListDestination} replace />
  }

  if (establishmentQuery.isError || !establishmentQuery.data) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader breadcrumb={provisionalBreadcrumb} title="Parceiro" />
        <div className="p-10 text-center">
          <p className="font-bold text-red-500">Não foi possível carregar o parceiro.</p>
          <button
            onClick={() => void establishmentQuery.refetch()}
            className="mt-3 font-black text-primary"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    )
  }

  const establishment = establishmentQuery.data
  const base = partnerBasePath(partnerId)
  const search = sharedSearch(location.search)
  const tabs = [
    { label: 'Visão geral', to: base, end: true },
    { label: 'Financeiro', to: `${base}/financeiro` },
    { label: 'Benefícios', to: `${base}/beneficios` },
    ...(can('canManageUsers') ? [{ label: 'Usuários', to: `${base}/usuarios` }] : []),
    { label: 'Configurações', to: `${base}/configuracoes` },
  ]

  const outletContext: PartnerOutletContext = {
    establishment,
    // Só a desativação tira o usuário da página; reativar fica em
    // Configurações, com o cabeçalho atualizado pelo refetch.
    onStatusChanged: (nextActive) => {
      if (!nextActive) navigate(partnersListDestination, { replace: true })
    },
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[36px] p-5 md:p-8 shadow-sm overflow-hidden relative">
        <div className="absolute -right-20 -top-24 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex items-start gap-4 md:gap-5 min-w-0">
          <div className="w-16 h-16 md:w-20 md:h-20 aspect-square shrink-0 bg-primary rounded-[24px] flex items-center justify-center text-white shadow-xl">
            <Building2 className="w-8 h-8 md:w-10 md:h-10" />
          </div>
          <div className="min-w-0 text-left flex-1">
            <PageHeader
              breadcrumb={[
                { label: 'Início', to: '/' },
                partnersCrumb,
                { label: establishment.name },
              ]}
              title={establishment.name}
              subtitle={[establishment.document, establishment.city, establishment.segment]
                .filter(Boolean)
                .join(' · ')}
              badges={
                <>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-primary">
                    Dados do TSE
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                      establishment.active
                        ? 'bg-green-500/10 text-green-500'
                        : 'bg-red-500/10 text-red-500'
                    }`}
                  >
                    {establishment.active ? 'Ativo' : 'Inativo'}
                  </span>
                </>
              }
            />
            {/* Só quem revisa extratos — a rota da conta (PP-142) exige a mesma
                flag, e um link para uma tela que redireciona é um beco sem saída. */}
            <Can perform="canReviewStatements">
              <Link
                to={accountPath(partnerId)}
                state={{ backTo: base, backLabel: 'Voltar para o parceiro' }}
                data-slot="partner-account-link"
                className="mt-4 inline-flex w-fit items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm font-black text-primary hover:border-primary transition-colors"
              >
                Ver conta do parceiro
              </Link>
            </Can>
          </div>
        </div>
      </header>

      {!establishment.active && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-4"
        >
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-500" />
          <div>
            <p className="text-sm font-black text-red-500">Inativo no TSE</p>
            <p className="mt-0.5 text-xs font-semibold text-text-muted">
              O histórico financeiro continua disponível.
            </p>
          </div>
        </div>
      )}

      <nav
        aria-label="Abas do parceiro"
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={`${tab.to}${search}`}
            end={tab.end}
            className={({ isActive }) =>
              `whitespace-nowrap border-b-2 px-4 py-3 text-xs font-black uppercase tracking-widest transition-colors ${
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-text-muted hover:text-text-base'
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      <Outlet context={outletContext} />
    </div>
  )
}

function usePartnerId(): string {
  const { partnerId = '' } = useParams<{ partnerId: string }>()
  return partnerId
}

export function PartnerOverviewRoute() {
  return <PartnerOverviewTab partnerId={usePartnerId()} />
}

export function PartnerFinancialRoute() {
  return <PartnerFinancialTab partnerId={usePartnerId()} />
}

export function PartnerBenefitsRoute() {
  return <PartnerBenefitsTab partnerId={usePartnerId()} />
}

/** Aba inexistente ou sem permissão: volta para a Visão geral, com a query. */
export function PartnerTabFallback() {
  const partnerId = usePartnerId()
  const location = useLocation()
  return <Navigate to={`${partnerBasePath(partnerId)}${sharedSearch(location.search)}`} replace />
}

export function PartnerUsersRoute() {
  const { can } = usePermission()
  const partnerId = usePartnerId()
  if (!can('canManageUsers')) return <PartnerTabFallback />
  return <PartnerUsersTab partnerId={partnerId} />
}

export function PartnerSettingsRoute() {
  const { establishment, onStatusChanged } = useOutletContext<PartnerOutletContext>()
  return <PartnerSettingsPanel establishment={establishment} onStatusChanged={onStatusChanged} />
}
