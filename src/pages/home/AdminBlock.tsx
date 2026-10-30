import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Settings } from 'lucide-react'
import { type NavLeaf, visibleNav } from '../../components/@core/nav-items'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { contextHref } from '../../features/context/context-href'
import { HOME_MONTHLY_SUMMARY_REQUIREMENT } from '../../features/context/context-support'
import { useWorkContext } from '../../features/context/use-work-context'
import { useMonthlySummary } from '../../features/dashboard/hooks/use-monthly-summary'
import {
  quantitativeConsumedNote,
  quantitativeIssuedNote,
} from '../../features/dashboard/quantitative-consumed'
import { summarizeDashboard } from '../../features/dashboard/summarize-dashboard'
import { formatCentsBRL } from '../../lib/format'

/**
 * As únicas áreas do menu cobertas pelos atalhos deste bloco (spec §3.1),
 * por prefixo de rota — não pelo rótulo do menu, que pode ser renomeado ou
 * acentuado de outro jeito em `nav-items.ts` sem nenhum erro de tipo.
 */
const ADMIN_ROUTE_PREFIXES = ['/usuarios', '/relatorios', '/brindes/']

function isAdminRoute(to: string): boolean {
  return ADMIN_ROUTE_PREFIXES.some((prefix) => to.startsWith(prefix))
}

/**
 * Bloco Administrativo do Início (PP-98): atalhos para as folhas visíveis de
 * Administração/Relatórios/Brindes + o resumo do mês do Dashboard, com os
 * mesmos totais de contagem — o monetário só aparece com
 * `canViewMonetaryTotals` (PP-51). O resumo só aparece com
 * `canViewMonthlyHistory`, a permissão que GET /dashboard/summary exige (I4).
 */
export function AdminBlock() {
  const { can } = usePermission()
  const { companyId, companyExplicit, period, unitIds } = useWorkContext()

  const shortcuts: NavLeaf[] = useMemo(() => {
    return visibleNav(can).flatMap((entry) => {
      if (entry.kind === 'leaf') return isAdminRoute(entry.to) ? [entry] : []
      return entry.children.filter((child) => isAdminRoute(child.to))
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
                  to={contextHref(to, { companyId, companyExplicit, period, unitIds }, can)}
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

/**
 * Resumo do mês: o período do cabeçalho, ou o mês atual quando não há um. A
 * mesma consulta e os mesmos totais do Dashboard (`useMonthlySummary` +
 * `summarizeDashboard`), para as duas telas não divergirem.
 */
function MonthlySummary() {
  const { canViewMonetaryTotals } = usePermission()
  const { effectivePeriod, summaryQuery } = useMonthlySummary()

  const totals = useMemo(
    () => summarizeDashboard(summaryQuery.data?.establishments ?? []),
    [summaryQuery.data],
  )

  // "+ Q quantitativos" (PP-95), a mesma nota do card do Dashboard: à parte
  // do número, que continua sendo só os consumos com valor.
  const quantitativeNote = useMemo(
    () => quantitativeConsumedNote(summaryQuery.data?.establishments ?? []),
    [summaryQuery.data],
  )
  const quantitativeIssued = useMemo(
    () => quantitativeIssuedNote(summaryQuery.data?.establishments ?? []),
    [summaryQuery.data],
  )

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
              {totals.establishmentCount.listed.toLocaleString('pt-BR')}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Vouchers Emitidos
            </dt>
            <dd className="text-xl font-black text-text-base">
              {/* Decisão do dono (30/10): a regra de Consumidos — só o financeiro. */}
              {totals.financialIssuedCount.toLocaleString('pt-BR')}
              {quantitativeIssued && (
                <>
                  {/* Uma frase só para o leitor de tela; o visível fica fora dele. */}
                  <span className="sr-only"> ({quantitativeIssued})</span>
                  <span
                    aria-hidden="true"
                    className="block text-[11px] font-black text-quantitative"
                  >
                    {quantitativeIssued}
                  </span>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Vouchers Consumidos
            </dt>
            <dd className="text-xl font-black text-text-base">
              {totals.consumedCount.toLocaleString('pt-BR')}
              {quantitativeNote && (
                <>
                  {/* Uma frase só para o leitor de tela; o visível fica fora dele. */}
                  <span className="sr-only"> ({quantitativeNote})</span>
                  <span
                    aria-hidden="true"
                    className="block text-[11px] font-black text-quantitative"
                  >
                    {quantitativeNote}
                  </span>
                </>
              )}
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
