import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw, Settings } from 'lucide-react'
import { type NavLeaf, visibleNav } from '../../components/@core/nav-items'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { HOME_MONTHLY_SUMMARY_REQUIREMENT } from '../../features/context/context-support'
import { currentPeriod } from '../../features/context/current-period'
import { useWorkContext } from '../../features/context/use-work-context'
import { getDashboardSummary } from '../../features/dashboard/api/get-dashboard-summary'
import { countEstablishments } from '../../features/dashboard/establishment-count'
import { formatCentsBRL } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'

/** As únicas áreas do menu cobertas pelos atalhos deste bloco (spec §3.1). */
const ADMIN_AREAS = ['Administração', 'Relatórios', 'Brindes']

/**
 * Bloco Administrativo do Início (PP-98): atalhos para as folhas visíveis de
 * Administração/Relatórios/Brindes + o resumo do mês do Dashboard, com os
 * mesmos totais de contagem — o monetário só aparece com
 * `canViewMonetaryTotals` (PP-51). O resumo só aparece com
 * `canViewMonthlyHistory`, a permissão que GET /dashboard/summary exige (I4).
 */
export function AdminBlock() {
  const { can } = usePermission()

  const shortcuts: NavLeaf[] = useMemo(() => {
    return visibleNav(can).flatMap((entry) => {
      if (entry.kind === 'leaf') return ADMIN_AREAS.includes(entry.label) ? [entry] : []
      return ADMIN_AREAS.includes(entry.label) ? entry.children : []
    })
  }, [can])

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex items-center gap-3">
        <Settings className="text-primary" size={20} />
        <h2 className="font-black text-lg text-text-base uppercase tracking-tighter">
          Administrativo
        </h2>
      </header>

      {shortcuts.length > 0 && (
        <nav aria-label="Atalhos administrativos">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shortcuts.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-page/40 p-4 text-sm font-bold text-text-base transition-colors hover:border-primary hover:text-primary"
                >
                  <Icon size={18} className="flex-shrink-0 text-primary" />
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* A mesma regra que liga o período do cabeçalho no Início: só o resumo
          o aplica, então só quem o vê ganha o seletor. */}
      {can(HOME_MONTHLY_SUMMARY_REQUIREMENT) && <MonthlySummary />}
    </section>
  )
}

/** Resumo do mês: o período do cabeçalho, ou o mês atual quando não há um. */
function MonthlySummary() {
  const { canViewMonetaryTotals } = usePermission()
  const { period } = useWorkContext()
  const effectivePeriod = period ?? currentPeriod()

  // Mesmo contrato do Dashboard (PP-98): `from`/`to` são o mesmo mês
  // (`DashboardQueryDto` só aceita `YYYY-MM`), o período do contexto ou o
  // mês atual quando nada foi escolhido.
  const summaryQuery = useQuery({
    queryKey: queryKeys.dashboard.summary(effectivePeriod, effectivePeriod),
    queryFn: () => getDashboardSummary({ from: effectivePeriod, to: effectivePeriod }),
  })

  const totals = useMemo(() => {
    const establishments = summaryQuery.data?.establishments ?? []
    const issuedCount = establishments.reduce((total, item) => total + item.issuedCount, 0)
    const consumedCount = establishments.reduce((total, item) => total + item.consumedCount, 0)
    const expiredCount = establishments.reduce((total, item) => total + item.expiredCount, 0)
    const totalDueCents = establishments.reduce(
      (total, item) =>
        total + item.statements.reduce((sum, statement) => sum + (statement.totalDueCents ?? 0), 0),
      0,
    )
    return {
      establishmentCount: countEstablishments(establishments).listed,
      issuedCount,
      consumedCount,
      expiredCount,
      totalDueCents,
    }
  }, [summaryQuery.data])

  const isEmpty = summaryQuery.isSuccess && (summaryQuery.data?.establishments.length ?? 0) === 0

  return (
    <div>
      <h3 className="mb-3 text-[10px] font-black uppercase tracking-widest text-text-muted">
        Resumo de {effectivePeriod}
      </h3>

      {summaryQuery.isPending && (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando resumo do mês...
        </p>
      )}

      {summaryQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-red-500">
            Não foi possível carregar o resumo do mês.
          </span>
          <button
            type="button"
            onClick={() => void summaryQuery.refetch()}
            className="inline-flex items-center gap-1 text-sm font-black text-primary cursor-pointer"
          >
            <RefreshCw size={14} /> Tentar de novo
          </button>
        </div>
      )}

      {summaryQuery.isSuccess && isEmpty && (
        <p className="text-sm font-bold text-text-muted">
          Nenhum dado disponível para este período.
        </p>
      )}

      {summaryQuery.isSuccess && !isEmpty && (
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Estabelecimentos
            </dt>
            <dd className="text-xl font-black text-text-base">
              {totals.establishmentCount.toLocaleString('pt-BR')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Vouchers Emitidos
            </dt>
            <dd className="text-xl font-black text-text-base">
              {totals.issuedCount.toLocaleString('pt-BR')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Vouchers Consumidos
            </dt>
            <dd className="text-xl font-black text-text-base">
              {totals.consumedCount.toLocaleString('pt-BR')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Vouchers Expirados
            </dt>
            <dd className="text-xl font-black text-text-base">
              {totals.expiredCount.toLocaleString('pt-BR')}
            </dd>
          </div>
          {canViewMonetaryTotals && (
            <div>
              <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                Repasse do mês
              </dt>
              <dd className="text-xl font-black text-primary">
                {formatCentsBRL(totals.totalDueCents)}
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}
