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

type WireSummary = Omit<DashboardSummaryResponse, 'establishments'> & {
  establishments: WireEstablishment[]
}

export async function getDashboardSummary(
  params: DashboardSummaryParams = {},
): Promise<DashboardSummaryResponse> {
  const searchParams = new URLSearchParams()
  if (params.from) searchParams.set('from', params.from)
  if (params.to) searchParams.set('to', params.to)

  const query = searchParams.toString()
  const response = await apiRequest<WireSummary>(`/dashboard/summary${query ? `?${query}` : ''}`)

  // Corpo vazio ou sem a lista (um 204, um HTML de fallback): devolvido como
  // veio, como antes desta normalização — a tela já trata a lista ausente.
  if (!response?.establishments) return response as DashboardSummaryResponse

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
