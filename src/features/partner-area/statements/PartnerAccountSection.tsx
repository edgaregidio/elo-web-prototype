import { useQuery } from '@tanstack/react-query'
import { hasAccountValues } from '../../account/account'
import { getAccountSummary } from '../../account/api/account-api'
import { AccountEntriesList } from '../../account/components/AccountEntriesList'
import { AccountSummaryCard } from '../../account/components/AccountSummaryCard'
import { usePermission } from '../../auth/hooks/use-permission'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'

/**
 * A conta do parceiro dentro do extrato do mês (PP-577): resumo do período e os
 * lançamentos, ambos da API — nada é somado das linhas. Sem `canViewMonthlyHistory`
 * (ou sem as chaves de valor na resposta) o resumo mostra só as contagens e a
 * lista perde as colunas de dinheiro.
 */
export function PartnerAccountSection({
  establishmentId,
  period,
}: {
  establishmentId: string
  period: string
}) {
  const { can } = usePermission()
  const canSeeValues = can('canViewMonthlyHistory')
  const summary = useQuery({
    queryKey: queryKeys.account.summary(establishmentId, period),
    queryFn: () => getAccountSummary(establishmentId, { period }),
  })

  // Quem diz o que este chamador pode ver é o RESUMO, e só depois de ele chegar.
  const showValues = canSeeValues && !(summary.isSuccess && !hasAccountValues(summary.data))

  return (
    <section aria-labelledby="partner-account-title" className="flex flex-col gap-4">
      <h2
        id="partner-account-title"
        className="text-[11px] font-semibold uppercase tracking-wider text-text-muted"
      >
        Conta do parceiro
      </h2>
      {summary.isError ? (
        <div
          role="alert"
          className="rounded-[28px] border border-border bg-card/40 p-8 text-center"
        >
          <p className="text-sm font-bold text-red-500">{normalizeError(summary.error).message}</p>
          <button
            type="button"
            onClick={() => void summary.refetch()}
            className="mt-3 text-sm font-semibold text-primary cursor-pointer"
          >
            Tentar de novo
          </button>
        </div>
      ) : summary.isPending ? (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando o resumo da conta…
        </p>
      ) : (
        <AccountSummaryCard summary={summary.data} hideValues={!canSeeValues} />
      )}
      <AccountEntriesList
        establishmentId={establishmentId}
        period={period}
        showValues={showValues}
      />
    </section>
  )
}
