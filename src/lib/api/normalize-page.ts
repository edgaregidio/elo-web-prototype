import type { PageResult } from '../../types/pagination.types'

/**
 * Página sempre completa a partir da resposta de uma listagem: corpo vazio
 * (204/sem JSON) vira página vazia, e campo ausente cai no que foi pedido.
 */
export function normalizePage<T>(
  response: PageResult<T> | undefined,
  params: { limit?: number; offset?: number },
  defaultLimit: number,
): PageResult<T> {
  if (!response) {
    return { items: [], total: 0, limit: params.limit ?? defaultLimit, offset: params.offset ?? 0 }
  }
  return {
    items: response.items ?? [],
    total: response.total ?? 0,
    limit: response.limit ?? params.limit ?? defaultLimit,
    offset: response.offset ?? params.offset ?? 0,
  }
}
