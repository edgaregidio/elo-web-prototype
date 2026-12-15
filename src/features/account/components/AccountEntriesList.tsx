import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { PaginationControl } from '../../../components/common/PaginationControl'
import { normalizeError } from '../../../lib/errors'
import { formatCentsBRL, formatDateTime } from '../../../lib/format'
import { queryKeys } from '../../../lib/query/query-keys'
import { COURTESY_LABEL } from '../../vouchers/voucher-value'
import { describeEntry, formatEntryAmount } from '../account'
import { listAccountEntries } from '../api/account-api'
import type { AccountEntry, ListAccountEntriesParams } from '../types/account.types'

const TH_CLASS = 'px-5 py-4 text-[11px] font-semibold uppercase tracking-wider text-text-muted'
const TD_CLASS = 'px-5 py-4 text-sm text-text-base'

/** De 30 em 30, como no App (PP-143). */
export const ACCOUNT_ENTRIES_PAGE_SIZE = 30

/** O saldo depois da linha; chave ausente é "—", nunca `R$ 0,00`. */
function balanceAfter(entry: AccountEntry): string {
  return typeof entry.balanceAfterCents === 'number' ? formatCentsBRL(entry.balanceAfterCents) : '—'
}

/**
 * Os lançamentos da conta do parceiro num período (PP-577), paginados no
 * servidor (`limit`/`offset`). O valor leva o sinal da direção e uma linha
 * quantitativa aparece como "Cortesia" — contada, nunca somada. Sem `showValues`
 * as colunas de dinheiro nem existem.
 */
export function AccountEntriesList({
  establishmentId,
  period,
  showValues,
  pageSize = ACCOUNT_ENTRIES_PAGE_SIZE,
}: {
  establishmentId: string
  period: string
  showValues: boolean
  pageSize?: number
}) {
  // A página é do período em que foi escolhida: trocar o período volta à primeira.
  const [pageState, setPageState] = useState({ period, page: 1 })
  const page = pageState.period === period ? pageState.page : 1
  const setPage = (next: number) => setPageState({ period, page: next })
  const params = useMemo<ListAccountEntriesParams>(
    () => ({ period, limit: pageSize, offset: (page - 1) * pageSize }),
    [period, pageSize, page],
  )
  const query = useQuery({
    queryKey: queryKeys.account.entries(establishmentId, params as Record<string, unknown>),
    queryFn: () => listAccountEntries(establishmentId, params),
    enabled: Boolean(establishmentId),
    placeholderData: keepPreviousData,
  })

  if (query.isError) {
    return (
      <div role="alert" className="rounded-[28px] border border-border bg-card/40 p-8 text-center">
        <p className="text-sm font-bold text-red-500">{normalizeError(query.error).message}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="mt-3 text-sm font-semibold text-primary cursor-pointer"
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  const items = query.data?.items ?? []
  const columns = showValues ? 4 : 2

  return (
    <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left">
          <thead className="bg-page/60 border-b border-border">
            <tr>
              <th className={TH_CLASS}>Data</th>
              <th className={TH_CLASS}>Descrição</th>
              {showValues && (
                <>
                  <th className={`${TH_CLASS} text-right`}>Valor</th>
                  <th className={`${TH_CLASS} text-right`}>Saldo após</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {query.isPending ? (
              <tr>
                <td colSpan={columns} className="px-5 py-8 text-center text-sm text-text-muted">
                  Carregando os lançamentos…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td
                  colSpan={columns}
                  data-slot="empty"
                  className="px-5 py-12 text-center text-sm font-bold text-text-muted"
                >
                  Nenhum lançamento neste mês.
                </td>
              </tr>
            ) : (
              items.map((entry) => (
                <tr
                  key={entry.id}
                  data-slot={entry.quantitative ? 'quantitative-row' : 'entry-row'}
                  className="hover:bg-primary/5"
                >
                  <td className={`${TD_CLASS} whitespace-nowrap text-text-muted`}>
                    {formatDateTime(entry.occurredAt)}
                  </td>
                  <td className={`${TD_CLASS} font-bold`}>{describeEntry(entry)}</td>
                  {showValues && (
                    <>
                      <td className={`${TD_CLASS} text-right font-bold`}>
                        {entry.quantitative ? COURTESY_LABEL : formatEntryAmount(entry)}
                      </td>
                      <td className={`${TD_CLASS} text-right font-bold`}>{balanceAfter(entry)}</td>
                    </>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <PaginationControl
        total={query.data?.total ?? 0}
        page={page}
        limit={pageSize}
        onPageChange={setPage}
      />
    </div>
  )
}
