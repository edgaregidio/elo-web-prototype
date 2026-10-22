import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../api/api-client'
import {
  fetchListPreferencesApi,
  putListPreferenceApi,
  deleteListPreferenceApi,
} from './list-preferences-api'

vi.mock('../api/api-client', () => ({ apiRequest: vi.fn() }))

describe('list-preferences-api (PP-468)', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('fetchListPreferencesApi busca o mapa completo', () => {
    void fetchListPreferencesApi()
    expect(apiRequest).toHaveBeenCalledWith('/auth/me/list-preferences', {
      op: 'listPreferences.getAll',
      method: 'GET',
      skipHealthNotification: true,
    })
  })

  it('putListPreferenceApi salva uma lista', () => {
    const pref = { columnOrder: ['a', 'b'], hiddenColumns: ['b'] }
    void putListPreferenceApi('vouchers', pref)
    expect(apiRequest).toHaveBeenCalledWith('/auth/me/list-preferences/vouchers', {
      op: 'listPreferences.put',
      method: 'PUT',
      body: pref,
      skipHealthNotification: true,
    })
  })

  it('putListPreferenceApi inclui viewMode quando presente', () => {
    const pref = { columnOrder: ['a'], hiddenColumns: [], viewMode: 'cards' as const }
    void putListPreferenceApi('vouchers', pref)
    expect(apiRequest).toHaveBeenCalledWith('/auth/me/list-preferences/vouchers', {
      op: 'listPreferences.put',
      method: 'PUT',
      body: pref,
      skipHealthNotification: true,
    })
  })

  it('deleteListPreferenceApi restaura o padrão', () => {
    void deleteListPreferenceApi('vouchers')
    expect(apiRequest).toHaveBeenCalledWith('/auth/me/list-preferences/vouchers', {
      op: 'listPreferences.delete',
      method: 'DELETE',
      skipHealthNotification: true,
    })
  })
})
