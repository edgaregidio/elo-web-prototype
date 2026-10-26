import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult, PaginationParams } from '../../../types/pagination.types'
import type {
  ListStatementWindowsParams,
  StatementWindow,
  StatementWindowHistoryEntry,
} from '../types/statement-window.types'

function emptyPage<T>(params: PaginationParams): PageResult<T> {
  return { items: [], total: 0, limit: params.limit ?? 50, offset: params.offset ?? 0 }
}

/**
 * `GET /statement-windows` — exige `canManageStatementWindows`; a API já
 * recorta pelo vínculo de quem chama. `situation` e `closingDay` são
 * aplicados antes da paginação, então `total` é o do conjunto filtrado.
 */
export async function listStatementWindows(
  params: ListStatementWindowsParams = {},
): Promise<PageResult<StatementWindow>> {
  const searchParams = new URLSearchParams()
  if (params.search) searchParams.set('search', params.search)
  if (params.situation) searchParams.set('situation', params.situation)
  if (params.closingDay) searchParams.set('closingDay', params.closingDay)
  if (params.sort) searchParams.set('sort', params.sort)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const query = searchParams.toString()
  const response = await apiRequest<PageResult<StatementWindow> | undefined>(
    `/statement-windows${query ? `?${query}` : ''}`,
    { op: 'statementWindow.list' },
  )
  return response ?? emptyPage(params)
}

/**
 * `PATCH /statement-windows/{id}` — o dia vale a partir do período SEGUINTE;
 * `null` volta ao último dia do mês. Pedir o dia vigente com troca agendada
 * cancela a troca; pedir o que já vale não grava nada (200 com o estado atual).
 */
export function updateStatementWindow(
  establishmentId: string,
  statementClosingDay: number | null,
): Promise<StatementWindow> {
  return apiRequest<StatementWindow>(`/statement-windows/${establishmentId}`, {
    op: 'statementWindow.update',
    method: 'PATCH',
    body: { statementClosingDay },
  })
}

/**
 * `GET /statement-windows/{id}/history` — da troca mais recente para a mais
 * antiga. Eventualmente consistente: a troca chega segundos depois do PATCH.
 */
export async function listStatementWindowHistory(
  establishmentId: string,
  params: PaginationParams = {},
): Promise<PageResult<StatementWindowHistoryEntry>> {
  const searchParams = new URLSearchParams()
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const query = searchParams.toString()
  const response = await apiRequest<PageResult<StatementWindowHistoryEntry> | undefined>(
    `/statement-windows/${establishmentId}/history${query ? `?${query}` : ''}`,
    { op: 'statementWindow.history' },
  )
  return response ?? emptyPage(params)
}
