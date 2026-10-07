import { apiRequest } from '../../../lib/api/api-client'
import type { HealthResponse } from '../types/health.types'

const HEALTH_TIMEOUT_MS = 5_000

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health', {
    op: 'health.get',
    method: 'GET',
    signal,
    timeoutMs: HEALTH_TIMEOUT_MS,
    cache: 'no-store',

    // A própria consulta de health não deve disparar outra consulta de health.
    skipHealthNotification: true,
  })
}
