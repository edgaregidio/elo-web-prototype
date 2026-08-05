import { apiRequest } from '../../../lib/api/api-client'
import type {
  CreateEstablishmentInput,
  Establishment,
  UpdateEstablishmentInput,
} from '../types/establishment.types'

export async function listEstablishments(): Promise<Establishment[]> {
  const response = await apiRequest<Establishment[] | { items: Establishment[] }>('/establishments')
  return Array.isArray(response) ? response : (response?.items ?? [])
}

export function getEstablishment(id: string): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`)
}

export function createEstablishment(input: CreateEstablishmentInput): Promise<Establishment> {
  return apiRequest<Establishment>('/establishments', {
    method: 'POST',
    body: input,
  })
}

export function updateEstablishment(
  id: string,
  input: UpdateEstablishmentInput,
): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, {
    method: 'PATCH',
    body: input,
  })
}

export function deactivateEstablishment(id: string): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, {
    method: 'DELETE',
  })
}
