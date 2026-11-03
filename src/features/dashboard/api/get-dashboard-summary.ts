import { apiRequest } from '../../../lib/api/api-client'
import type {
  DashboardSummaryParams,
  DashboardSummaryResponse,
  EstablishmentDashboardSummary,
} from '../types/dashboard-summary.types'

/** O item como pode chegar do fio: `active` só existe desde o PP-39. */
type WireEstablishment = Omit<EstablishmentDashboardSummary, 'active'> & {
  active?: boolean
}

/** O corpo como pode chegar: a lista (e o próprio corpo) podem faltar. */
type WireSummary = Omit<DashboardSummaryResponse, 'establishments'> & {
  establishments?: WireEstablishment[]
}

export async function getDashboardSummary(
  params: DashboardSummaryParams = {},
): Promise<DashboardSummaryResponse> {
  const searchParams = new URLSearchParams()
  if (params.from) searchParams.set('from', params.from)
  if (params.to) searchParams.set('to', params.to)
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.company) searchParams.set('company', params.company)
  for (const unit of params.salesUnit ?? []) searchParams.append('salesUnit', unit)

  const query = searchParams.toString()
  const response = await apiRequest<WireSummary | undefined>(
    `/dashboard/summary${query ? `?${query}` : ''}`,
    { op: 'dashboard.summary' },
  )

  // Sem uma lista para normalizar (corpo vazio, objeto sem `establishments`):
  // devolvido exatamente como veio, como antes desta normalização existir —
  // ela só acrescenta `active`, não passa a validar a resposta.
  if (!response || !Array.isArray(response.establishments)) {
    return response as DashboardSummaryResponse
  }

  // Normalizado AQUI, uma vez: contra uma API anterior ao PP-39 o campo não
  // vem, e ausência não é motivo para marcar ninguém como inativo. Daqui para
  // dentro `active` é sempre um booleano de verdade.
  return {
    ...response,
    establishments: response.establishments.map((entry) => ({
      ...entry,
      active: entry.active ?? true,
    })),
  }
}
