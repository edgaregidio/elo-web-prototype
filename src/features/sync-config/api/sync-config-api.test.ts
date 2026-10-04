import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  getSyncConfig,
  listSyncConfigOptions,
  processSyncConfig,
  saveSyncConfigDraft,
} from './sync-config-api'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

const DOCUMENT = { tenants: ['7'], units: [], partners: ['1026'], giftTypes: { '1026': ['12'] } }

describe('syncConfigApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lê a configuração em GET /sync-config', () => {
    vi.mocked(apiRequest).mockResolvedValue({})

    void getSyncConfig()

    expect(apiRequest).toHaveBeenCalledWith('/sync-config')
  })

  it('salva o rascunho em PATCH /sync-config com o documento inteiro', () => {
    vi.mocked(apiRequest).mockResolvedValue({})

    void saveSyncConfigDraft(DOCUMENT)

    expect(apiRequest).toHaveBeenCalledWith('/sync-config', { method: 'PATCH', body: DOCUMENT })
  })

  it('processa em POST /sync-config/process, sem corpo', () => {
    vi.mocked(apiRequest).mockResolvedValue({})

    void processSyncConfig()

    expect(apiRequest).toHaveBeenCalledWith('/sync-config/process', { method: 'POST' })
  })

  it('mapeia o seletor por nome: busca, ids a resolver e parceiro dos tipos de brinde', () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    void listSyncConfigOptions('tenants')
    void listSyncConfigOptions('tenants', { search: 'porto', limit: 20 })
    void listSyncConfigOptions('units', { ids: ['153', '154'], limit: 2 })
    void listSyncConfigOptions('gift-types', { partner: '1026', search: 'jantar' })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/sync-config/options/tenants')
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/sync-config/options/tenants?search=porto&limit=20',
    )
    expect(apiRequest).toHaveBeenNthCalledWith(
      3,
      '/sync-config/options/units?ids=153%2C154&limit=2',
    )
    expect(apiRequest).toHaveBeenNthCalledWith(
      4,
      '/sync-config/options/gift-types?search=jantar&partner=1026',
    )
  })

  it('completa a resposta na borda: campo ausente ou nulo vira o vazio, id numérico vira string', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      draft: {
        document: { tenants: [7, 9], giftTypes: null },
        updatedAt: '2026-10-02T09:00:00Z',
        updatedBy: null,
      },
      published: null,
    })

    await expect(getSyncConfig()).resolves.toEqual({
      draft: {
        document: { tenants: ['7', '9'], units: [], partners: [], giftTypes: {} },
        updatedAt: '2026-10-02T09:00:00Z',
        updatedBy: null,
      },
      published: null,
      lastPush: null,
      appliedVersion: null,
    })
  })

  it('normaliza uma resposta vazia do seletor para uma página vazia', async () => {
    vi.mocked(apiRequest).mockResolvedValue(undefined)

    await expect(listSyncConfigOptions('partners', { limit: 20 })).resolves.toEqual({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    })
  })
})
