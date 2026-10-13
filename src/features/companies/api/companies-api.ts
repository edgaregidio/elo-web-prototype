import { apiRequest } from '../../../lib/api/api-client'
import type { PageResult } from '../../../types/pagination.types'
import type { BusinessUnit, Company } from '../types/company.types'

export interface ListCompaniesParams {
  search?: string
  limit?: number
  offset?: number
}

export interface ListCompanyUnitsParams {
  /** `true` devolve só as unidades ativas — as únicas que entram num vínculo. */
  active?: boolean
  limit?: number
  offset?: number
}

/** O máximo que uma empresa tem de salas hoje cabe folgado numa página só. */
export const COMPANY_UNITS_PAGE_SIZE = 200

function normalizePage<T>(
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

/** `GET /companies` — exige `canViewCompanyStructure`. */
export async function listCompanies(
  params: ListCompaniesParams = {},
): Promise<PageResult<Company>> {
  const searchParams = new URLSearchParams()
  if (params.search) searchParams.set('search', params.search)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<Company> | undefined>(
    `/companies${queryStr ? `?${queryStr}` : ''}`,
    { op: 'company.list' },
  )
  return normalizePage(response, params, 50)
}

/**
 * `GET /companies/{id}/units` — exige `canViewCompanyStructure`; 404 tanto
 * para empresa inexistente quanto para empresa fora do vínculo de quem chama.
 */
export async function listCompanyUnits(
  companyId: string,
  params: ListCompanyUnitsParams = {},
): Promise<PageResult<BusinessUnit>> {
  const searchParams = new URLSearchParams()
  if (params.active !== undefined) searchParams.set('active', String(params.active))
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<BusinessUnit> | undefined>(
    `/companies/${encodeURIComponent(companyId)}/units${queryStr ? `?${queryStr}` : ''}`,
    { op: 'company.listUnits' },
  )
  return normalizePage(response, params, COMPANY_UNITS_PAGE_SIZE)
}
