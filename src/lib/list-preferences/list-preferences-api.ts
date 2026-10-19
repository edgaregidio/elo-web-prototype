import { apiRequest } from '../api/api-client'
import type { ListId } from '../../components/list/list-ids'

// `skipHealthNotification` em toda chamada: preferência de colunas é
// acessória — uma falha aqui é só `console.warn` (ver `useListPreferences`) e
// não pode acender o aviso global de "sistema indisponível".

export interface ListPreference {
  columnOrder: string[]
  hiddenColumns: string[]
  viewMode?: 'table' | 'cards'
}

export function fetchListPreferencesApi(): Promise<Record<string, ListPreference>> {
  return apiRequest('/auth/me/list-preferences', {
    op: 'listPreferences.getAll',
    method: 'GET',
    skipHealthNotification: true,
  })
}

export function putListPreferenceApi(
  listId: ListId,
  pref: ListPreference,
): Promise<ListPreference> {
  return apiRequest(`/auth/me/list-preferences/${listId}`, {
    op: 'listPreferences.put',
    method: 'PUT',
    body: pref,
    skipHealthNotification: true,
  })
}

export function deleteListPreferenceApi(listId: ListId): Promise<void> {
  return apiRequest(`/auth/me/list-preferences/${listId}`, {
    op: 'listPreferences.delete',
    method: 'DELETE',
    skipHealthNotification: true,
  })
}
