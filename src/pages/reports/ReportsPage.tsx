import { PageHeader } from '../../components/@core/PageHeader'
import { REPORT_TABS, TAB_PARAM, type ReportTabKey } from './report-filters'
import { ReportsFilters } from './ReportsFilters'
import { AgingTab } from './tabs/AgingTab'
import { ByBenefitTab } from './tabs/ByBenefitTab'
import { OverviewTab } from './tabs/OverviewTab'
import { PayoutsTab } from './tabs/PayoutsTab'
import { RankingTab } from './tabs/RankingTab'
import { UsageTab } from './tabs/UsageTab'
import { useReportContext, type ReportContext } from './use-report-context'

const TAB_COMPONENT: Record<ReportTabKey, (props: { ctx: ReportContext }) => React.ReactNode> = {
  'visao-geral': OverviewTab,
  uso: UsageTab,
  repasse: PayoutsTab,
  ranking: RankingTab,
  'por-brinde': ByBenefitTab,
  pendencias: AgingTab,
}

/**
 * Relatórios (PP-106), sobre as rotas de PP-401/PP-402: seis abas na URL
 * (`?aba=`), cada uma com gráfico + tabela equivalente + CSV. Carregada sob
 * demanda (`React.lazy` em `routes.tsx`): a camada de gráficos não pesa no
 * bundle inicial.
 */
export function ReportsPage() {
  const ctx = useReportContext()
  const Tab = TAB_COMPONENT[ctx.filters.tab]

  return (
    <div className="flex flex-col gap-6 animate-in fade-in duration-500 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Relatórios' }]}
        title="Relatórios"
      />

      <div
        role="tablist"
        aria-label="Relatórios"
        className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto"
      >
        {REPORT_TABS.map((tab) => {
          const active = tab.key === ctx.filters.tab
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => ctx.setParam(TAB_PARAM, tab.key === 'visao-geral' ? null : tab.key)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                active ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <section
        role="tabpanel"
        aria-label={REPORT_TABS.find((t) => t.key === ctx.filters.tab)?.label}
        className="flex flex-col gap-6 rounded-3xl border border-border bg-card p-6 shadow-sm"
      >
        <ReportsFilters ctx={ctx} />
        {/* `key`: trocar de aba remonta (o estado de ordenação da tabela não vaza). */}
        <Tab key={ctx.filters.tab} ctx={ctx} />
      </section>
    </div>
  )
}

export default ReportsPage
