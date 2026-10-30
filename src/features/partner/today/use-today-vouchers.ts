import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query/query-keys'
import { listVouchers } from '../../vouchers/api/vouchers-api'
import { saoPauloDay, todayBounds } from './day-bounds'

export const TODAY_PAGE_SIZE = 20

/**
 * Check-ins do dia (PP-524): `GET /vouchers` filtrado no servidor
 * (`status=CONSUMED`, `consumedFrom`/`consumedTo` do dia em São Paulo,
 * `sort=-consumedAt`) e paginado de verdade — nenhum filtro de dia no cliente.
 * A família `queryKeys.vouchers.all` é invalidada a cada baixa.
 */
export function useTodayVouchers(page: number, limit: number = TODAY_PAGE_SIZE) {
  // Aba aberta de um dia para o outro: o dia é reavaliado ao voltar o foco e a cada minuto,
  // senão o `queryFn` seguiria com os limites de ontem.
  const [day, setDay] = useState(() => saoPauloDay(new Date()))
  useEffect(() => {
    const sync = () => setDay(saoPauloDay(new Date()))
    const timer = setInterval(sync, 60_000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  const { from, to } = useMemo(() => todayBounds(new Date(`${day}T12:00:00Z`)), [day])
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
