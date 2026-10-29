import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listVouchers } from '../../vouchers/api/vouchers-api'
import { todayBounds } from './day-bounds'

export const TODAY_PAGE_SIZE = 20

/**
 * Check-ins do dia (PP-524): `GET /vouchers` filtrado no servidor
 * (`status=CONSUMED`, `consumedFrom`/`consumedTo` do dia em São Paulo,
 * `sort=-consumedAt`) e paginado de verdade — nenhum filtro de dia no cliente.
 * A família `queryKeys.vouchers.all` é invalidada a cada baixa.
 */
export function useTodayVouchers(page: number, limit: number = TODAY_PAGE_SIZE) {
  const { from, to } = todayBounds()
  const params = {
    status: 'CONSUMED',
    consumedFrom: from,
    consumedTo: to,
    sort: '-consumedAt',
    // Contagem e total do dia vêm da API (PP-538), nunca somados na tela.
    withTotals: true,
    limit,
    offset: (page - 1) * limit,
  }
  return useQuery({
    queryKey: queryKeys.vouchers.list(params),
    queryFn: () => listVouchers(params),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  })
}
