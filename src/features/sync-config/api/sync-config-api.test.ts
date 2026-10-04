import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  getSyncConfig,
  listSyncConfigOptions,
  processSyncConfig,
  saveSyncConfigDraft,
} from './sync-config-api'
import { UnexpectedSyncConfigResponseError } from '../sync-config-errors'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

const DOCUMENT = { tenants: ['7'], units: [], partners: ['1026'], giftTypes: { '1026': ['12'] } }

/** Resposta válida mínima: os testes de rota esperam a promessa (nada fica sem tratar). */
const EMPTY_VIEW = { draft: null, published: null, lastPush: null, appliedVersion: null }

describe('syncConfigApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lê a configuração em GET /sync-config', async () => {
    vi.mocked(apiRequest).mockResolvedValue(EMPTY_VIEW)

    await expect(getSyncConfig()).resolves.toEqual(EMPTY_VIEW)

    expect(apiRequest).toHaveBeenCalledWith('/sync-config')
  })

  it('salva o rascunho em PATCH /sync-config com o documento inteiro', async () => {
    vi.mocked(apiRequest).mockResolvedValue(EMPTY_VIEW)

    await saveSyncConfigDraft(DOCUMENT)

    expect(apiRequest).toHaveBeenCalledWith('/sync-config', { method: 'PATCH', body: DOCUMENT })
  })

  it('processa em POST /sync-config/process, sem corpo', async () => {
    vi.mocked(apiRequest).mockResolvedValue(EMPTY_VIEW)

    await processSyncConfig()

    expect(apiRequest).toHaveBeenCalledWith('/sync-config/process', { method: 'POST' })
  })

  it('item que nem objeto é fica de fora, sem derrubar a página', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      items: [null, 3, { id: 7, name: 'PORTO' }],
      total: 3,
      limit: 20,
      offset: 0,
    })
    const page = await listSyncConfigOptions('tenants', { limit: 20 })
    expect(page.items).toEqual([{ id: '7', name: 'PORTO', description: null }])
    expect(page.complete).toBe(false)
  })

  it('mapeia o seletor por nome: busca, ids a resolver e parceiro dos tipos de brinde', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    await listSyncConfigOptions('tenants')
    await listSyncConfigOptions('tenants', { search: 'porto', limit: 20 })
    await listSyncConfigOptions('units', { ids: ['153', '154'], limit: 2 })
    await listSyncConfigOptions('gift-types', { partner: '1026', search: 'jantar' })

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

  it('confere a resposta na borda: id numérico vira string; opcionais nulos ficam nulos', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      draft: {
        document: { tenants: [7, 9], units: [], partners: [], giftTypes: {} },
        updatedAt: '2026-10-02T09:00:00Z',
        updatedBy: null,
      },
      published: null,
      appliedVersion: null,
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

  it('documento fora do formato é ERRO, nunca o vazio (que no gav-tse é "todos")', async () => {
    // Ex.: a forma do branch do PP-234, com o rascunho achatado.
    vi.mocked(apiRequest).mockResolvedValue({
      draft: { tenants: ['7'], units: [], partners: [], giftTypes: {}, revision: 3 },
      published: null,
    })

    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('push ou versão aplicada de tipo errado é erro, não uma comparação com null/texto', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      draft: null,
      published: null,
      lastPush: { version: null, requestedAt: null, acceptedAt: null, error: null },
    })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)

    vi.mocked(apiRequest).mockResolvedValueOnce({
      draft: null,
      published: null,
      appliedVersion: '3',
    })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('opção sem id canônico ou nome fica de fora; página sem nenhuma opção válida é erro', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [
        { id: '153', name: 'Gramado', description: { tseId: '6' } },
        { id: '154', name: null },
        { tseId: '155', name: 'Sem id' },
      ],
      total: 3,
      limit: 20,
      offset: 0,
    })
    await expect(listSyncConfigOptions('units')).resolves.toMatchObject({
      // Descrição que não é texto vira ausente (o picker a renderiza direto).
      items: [{ id: '153', name: 'Gramado', description: null }],
      total: 1,
      complete: false,
    })

    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ tseId: '153', name: 'X' }],
      total: 1,
      limit: 20,
      offset: 0,
    })
    await expect(listSyncConfigOptions('tenants')).rejects.toBeInstanceOf(
      UnexpectedSyncConfigResponseError,
    )
  })

  it('erro do push é texto livre: recusa e UNCONFIRMED passam (a tela precisa mostrá-los)', async () => {
    for (const error of ['partner 1026 has a gift type list', 'UNCONFIRMED:get-failed']) {
      vi.mocked(apiRequest).mockResolvedValueOnce({
        draft: null,
        published: null,
        lastPush: {
          version: 3,
          requestedAt: '2026-10-01T12:00:00Z',
          acceptedAt: null,
          error,
        },
        appliedVersion: null,
      })
      await expect(getSyncConfig()).resolves.toMatchObject({ lastPush: { error } })
    }
  })

  it('seção que não é objeto (nem nula) é erro, não "nenhuma"', async () => {
    for (const bad of [{ draft: 'x' }, { published: 3 }, { lastPush: true }]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({ ...EMPTY_VIEW, ...bad })
      await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
    }
  })

  it('appliedVersion ausente é erro: sem ela, "aceita" apareceria em verde às cegas', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ draft: null, published: null, lastPush: null })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('carimbo que só o Date.parse entende ("2024") é erro, não uma data de anos atrás', async () => {
    for (const requestedAt of [
      '2024',
      '1',
      '2026-10-01',
      '2026-10-01T12:00:00+0300',
      '2026-02-30T00:00Z', // o Date.parse rolaria para 02/03
      '2026-10-01T24:30:00Z',
    ]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({
        draft: null,
        published: null,
        lastPush: { version: 3, requestedAt, acceptedAt: null, error: null },
        appliedVersion: null,
      })
      await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
    }
  })

  it('data ilegível é erro (desligaria o corte de travado e mostraria "Invalid Date")', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      draft: null,
      published: null,
      lastPush: { version: 3, requestedAt: '', acceptedAt: null, error: null },
    })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('versão publicada ausente é erro: todas as comparações de versão partem dela', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      draft: null,
      published: {
        document: { tenants: [], units: [], partners: [], giftTypes: {} },
        publishedAt: '2026-10-01T12:00:00Z',
        publishedBy: null,
      },
    })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('resposta inteira (limit ecoado cobre o pedido, total todo devolvido) é marcada completa', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ id: '7', name: 'A' }],
      total: 1,
      limit: 2,
      offset: 0,
    })
    await expect(
      listSyncConfigOptions('tenants', { ids: ['7', '9'], limit: 2 }),
    ).resolves.toMatchObject({
      complete: true,
    })

    // Servidor com teto: pediu 50, ecoou 20 — o que falta pode só não ter vindo.
    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 0, limit: 20, offset: 0 })
    await expect(listSyncConfigOptions('tenants', { limit: 50 })).resolves.toMatchObject({
      complete: false,
    })
  })

  it('página sem itens é "nenhuma opção"; corpo sem lista de itens é formato desconhecido', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 0 })
    await expect(listSyncConfigOptions('partners', { limit: 20 })).resolves.toEqual({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
      // Sem `limit` ecoado pelo servidor, não dá para afirmar que veio tudo.
      complete: false,
    })

    // Ex.: 204, ou o index.html do fallback de SPA.
    vi.mocked(apiRequest).mockResolvedValueOnce(undefined)
    await expect(listSyncConfigOptions('partners')).rejects.toBeInstanceOf(
      UnexpectedSyncConfigResponseError,
    )
  })
})
