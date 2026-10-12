import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  getSyncConfig,
  getSyncConfigStatus,
  listSyncConfigOptions,
  processSyncConfig,
  saveSyncConfigDraft,
} from './sync-config-api'
import { UnexpectedSyncConfigResponseError } from '../sync-config-errors'

vi.mock('../../../lib/api/api-client', () => ({
  apiRequest: vi.fn(),
}))

const DOCUMENT = { tenants: ['7'], units: [], partners: ['1026'], giftTypes: { '1026': ['12'] } }

const NEVER_PUBLISHED = {
  status: 'NEVER_PUBLISHED',
  version: null,
  requestedAt: null,
  acceptedAt: null,
  error: null,
  backfillJobs: [],
}

/** Resposta válida mínima (a forma real do voucher-api): nada salvo, nada publicado. */
const EMPTY_VIEW = {
  draft: null,
  published: null,
  draftDiffersFromPublished: false,
  push: NEVER_PUBLISHED,
}

const DRAFT = {
  ...DOCUMENT,
  revision: 4,
  updatedBy: '7b0c1f3e-8f62-4c1e-9d2a-0f3f0e9f4a11',
  updatedAt: '2026-10-02T09:00:00.000Z',
}

const PUBLISHED = {
  version: 3,
  filter: DOCUMENT,
  publishedBy: '7b0c1f3e-8f62-4c1e-9d2a-0f3f0e9f4a11',
  publishedAt: '2026-10-01T12:00:00.000Z',
  draftRevision: 4,
}

const CONFIRMED_PUSH = {
  status: 'CONFIRMED',
  version: 3,
  requestedAt: '2026-10-01T12:00:01.000Z',
  acceptedAt: '2026-10-01T12:00:02.000Z',
  error: null,
  backfillJobs: [{ resource: 'units', jobId: 'j1' }],
}

const REMOTE = {
  reachable: true,
  refreshing: false,
  present: true,
  version: 3,
  appliedAt: '2026-10-01T12:05:00.000Z',
  receivedAt: '2026-10-01T12:00:02.000Z',
  source: 'database',
  matchesPublished: true,
  filter: null,
  error: null,
  readAt: '2026-10-01T12:06:00.000Z',
}

describe('syncConfigApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('lê a configuração em GET /sync-config', async () => {
    vi.mocked(apiRequest).mockResolvedValue(EMPTY_VIEW)

    await expect(getSyncConfig()).resolves.toEqual(EMPTY_VIEW)

    expect(apiRequest).toHaveBeenCalledWith('/sync-config', { op: 'syncConfig.get' })
  })

  it('lê rascunho ACHATADO com revisão, versão publicada em `filter` e o push com status', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      draft: DRAFT,
      published: PUBLISHED,
      draftDiffersFromPublished: false,
      push: CONFIRMED_PUSH,
    })

    await expect(getSyncConfig()).resolves.toEqual({
      draft: DRAFT,
      published: PUBLISHED,
      draftDiffersFromPublished: false,
      push: CONFIRMED_PUSH,
    })
  })

  it('salva o rascunho em PATCH /sync-config com as quatro dimensões e a revisão conferida (PP-315)', async () => {
    vi.mocked(apiRequest).mockResolvedValue(EMPTY_VIEW)

    // Um rascunho lido da API carrega `revision` e autores: nada disso vai no
    // corpo (chave desconhecida é 400). A revisão vai como `draftRevision`, a
    // precondição — e é a lida ANTES de editar, não a do objeto.
    await saveSyncConfigDraft(DRAFT, 4)
    await saveSyncConfigDraft(DOCUMENT, 0)

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/sync-config', {
      op: 'syncConfig.saveDraft',
      method: 'PATCH',
      body: { ...DOCUMENT, draftRevision: 4 },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/sync-config', {
      op: 'syncConfig.saveDraft',
      method: 'PATCH',
      body: { ...DOCUMENT, draftRevision: 0 },
    })
  })

  it('processa em POST /sync-config/process com a revisão conferida, e só as chaves ligadas', async () => {
    vi.mocked(apiRequest).mockResolvedValue(EMPTY_VIEW)

    await processSyncConfig({ draftRevision: 4 })
    await processSyncConfig({ draftRevision: 4, confirmUnfiltered: false, resync: false })
    await processSyncConfig({ draftRevision: 5, confirmUnfiltered: true, resync: true })

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/sync-config/process', {
      op: 'syncConfig.process',
      method: 'POST',
      body: { draftRevision: 4 },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/sync-config/process', {
      op: 'syncConfig.process',
      method: 'POST',
      body: { draftRevision: 4 },
    })
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/sync-config/process', {
      op: 'syncConfig.process',
      method: 'POST',
      body: { draftRevision: 5, confirmUnfiltered: true, resync: true },
    })
  })

  it('lê o status ao vivo em GET /sync-config/status', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ push: CONFIRMED_PUSH, remote: REMOTE })

    await expect(getSyncConfigStatus()).resolves.toEqual({ push: CONFIRMED_PUSH, remote: REMOTE })
    expect(apiRequest).toHaveBeenCalledWith('/sync-config/status', { op: 'syncConfig.status' })
  })

  it('status com o gav-tse fora do ar (nulos, `reachable: false`) é lido, não recusado', async () => {
    const unreachable = {
      ...REMOTE,
      reachable: false,
      present: null,
      version: null,
      appliedAt: null,
      receivedAt: null,
      source: null,
      matchesPublished: null,
      error: 'ECONNREFUSED',
    }
    vi.mocked(apiRequest).mockResolvedValue({ push: CONFIRMED_PUSH, remote: unreachable })
    await expect(getSyncConfigStatus()).resolves.toMatchObject({
      remote: { reachable: false, version: null, error: 'ECONNREFUSED' },
    })
  })

  it('instantes que o gav-tse informa (repassados verbatim) não precisam ser ISO estrito', async () => {
    // O voucher-api repassa `appliedAt`/`receivedAt` do gav-tse sem conferir o
    // formato: um fuso sem dois-pontos lá não pode derrubar a leitura inteira.
    const remote = {
      ...REMOTE,
      appliedAt: '2026-10-07T12:00:00+0000',
      receivedAt: '2026-10-07 12:00:00+00',
    }
    vi.mocked(apiRequest).mockResolvedValue({ push: CONFIRMED_PUSH, remote })
    await expect(getSyncConfigStatus()).resolves.toMatchObject({ remote })

    // Tipo errado continua erro.
    vi.mocked(apiRequest).mockResolvedValue({
      push: CONFIRMED_PUSH,
      remote: { ...REMOTE, appliedAt: 1696680000 },
    })
    await expect(getSyncConfigStatus()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('PP-345: lê o filtro EM VIGOR lá; ausente ou fora do formato vira null (não sabemos), nunca vazio', async () => {
    const filter = { tenants: ['7'], units: [], partners: ['1026'], giftTypes: { '1026': ['12'] } }
    vi.mocked(apiRequest).mockResolvedValueOnce({
      push: CONFIRMED_PUSH,
      remote: { ...REMOTE, filter },
    })
    await expect(getSyncConfigStatus()).resolves.toMatchObject({ remote: { filter } })

    const { filter: _absent, ...withoutFilter } = REMOTE
    void _absent
    vi.mocked(apiRequest).mockResolvedValueOnce({ push: CONFIRMED_PUSH, remote: withoutFilter })
    await expect(getSyncConfigStatus()).resolves.toMatchObject({ remote: { filter: null } })

    vi.mocked(apiRequest).mockResolvedValueOnce({
      push: CONFIRMED_PUSH,
      remote: { ...REMOTE, filter: { tenants: '7' } },
    })
    await expect(getSyncConfigStatus()).resolves.toMatchObject({ remote: { filter: null } })
  })

  it('status com versão ao vivo de tipo errado é erro, não uma comparação com texto', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      push: CONFIRMED_PUSH,
      remote: { ...REMOTE, version: '3' },
    })
    await expect(getSyncConfigStatus()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)

    vi.mocked(apiRequest).mockResolvedValueOnce({ push: CONFIRMED_PUSH })
    await expect(getSyncConfigStatus()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('item que nem objeto é fica de fora, sem derrubar a página', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      items: [null, 3, { tseId: 7, name: 'PORTO', orphaned: false, acronym: 'PAR' }],
      total: 3,
      limit: 20,
      offset: 0,
    })
    const page = await listSyncConfigOptions('tenants', { limit: 20 })
    expect(page.items).toEqual([{ tseId: '7', name: 'PORTO', orphaned: false, acronym: 'PAR' }])
    expect(page.complete).toBe(false)
  })

  it('mapeia o seletor por nome: busca e parceiro (`partnerTseId`) dos tipos de brinde', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    await listSyncConfigOptions('tenants')
    await listSyncConfigOptions('tenants', { search: 'porto', limit: 20 })
    await listSyncConfigOptions('gift-types', { partnerTseId: '1026', search: 'jantar' })

    const op = { op: 'syncConfig.options' }
    expect(apiRequest).toHaveBeenNthCalledWith(1, '/sync-config/options/tenants', op)
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      '/sync-config/options/tenants?search=porto&limit=20',
      op,
    )
    expect(apiRequest).toHaveBeenNthCalledWith(
      3,
      '/sync-config/options/gift-types?search=jantar&partnerTseId=1026',
      op,
    )
  })

  it('cada lista traz os seus campos próprios; `orphaned` só é verdadeiro quando o servidor diz', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ tseId: '153', name: 'Gramado', tenantTseId: '6', tenantName: 'GRAMADO PARKS' }],
      total: 1,
      limit: 20,
      offset: 0,
    })
    await expect(listSyncConfigOptions('units', { limit: 20 })).resolves.toMatchObject({
      items: [
        {
          tseId: '153',
          name: 'Gramado',
          orphaned: false,
          tenantTseId: '6',
          tenantName: 'GRAMADO PARKS',
        },
      ],
    })

    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [
        { tseId: '12', name: 'Jantar', orphaned: true, partnerTseId: 1026, partnerName: null },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    })
    await expect(listSyncConfigOptions('gift-types', { limit: 20 })).resolves.toMatchObject({
      items: [
        { tseId: '12', name: 'Jantar', orphaned: true, partnerTseId: '1026', partnerName: null },
      ],
    })
  })

  it('confere a resposta na borda: id numérico vira string; opcionais nulos ficam nulos', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: { ...DRAFT, tenants: [7, 9], updatedBy: null, updatedAt: null },
      draftDiffersFromPublished: true,
    })

    await expect(getSyncConfig()).resolves.toMatchObject({
      draft: { tenants: ['7', '9'], revision: 4, updatedBy: null, updatedAt: null },
      published: null,
      draftDiffersFromPublished: true,
    })
  })

  it('a forma ASSUMIDA antes do PP-234 (`document`, `lastPush`, `appliedVersion`) é recusada', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      draft: { document: DOCUMENT, updatedAt: '2026-10-02T09:00:00Z', updatedBy: null },
      published: null,
      lastPush: null,
      appliedVersion: null,
    })

    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('dimensão ausente é ERRO, nunca o vazio (que no gav-tse é "todos")', async () => {
    const withoutUnits: Record<string, unknown> = { ...DRAFT }
    delete withoutUnits.units
    vi.mocked(apiRequest).mockResolvedValueOnce({ ...EMPTY_VIEW, draft: withoutUnits })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)

    vi.mocked(apiRequest).mockResolvedValueOnce({
      ...EMPTY_VIEW,
      published: { ...PUBLISHED, filter: undefined },
    })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('rascunho sem revisão utilizável é erro: o POST não teria o que conferir', async () => {
    for (const revision of [undefined, 0, '4', 1.5]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({ ...EMPTY_VIEW, draft: { ...DRAFT, revision } })
      await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
    }
  })

  it('autor fora do formato só some (cosmético), sem derrubar a tela', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: { ...DRAFT, updatedBy: { id: 'u1', name: 'Hugo' } },
      published: { ...PUBLISHED, publishedBy: 42 },
      push: CONFIRMED_PUSH,
    })
    await expect(getSyncConfig()).resolves.toMatchObject({
      draft: { updatedBy: null },
      published: { publishedBy: null },
    })
  })

  it('push ausente, status fora do enum ou sem versão é erro, não um status adivinhado', async () => {
    for (const push of [
      undefined,
      { ...CONFIRMED_PUSH, status: 'ACCEPTED' },
      { ...CONFIRMED_PUSH, version: null },
      { ...CONFIRMED_PUSH, backfillJobs: 'x' },
    ]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({ ...EMPTY_VIEW, published: PUBLISHED, push })
      await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
    }
  })

  it('draftDiffersFromPublished ausente é erro: sem ele, "processado" seria adivinhado', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ draft: null, published: null, push: NEVER_PUBLISHED })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('erro do push é texto livre: recusa e não confirmado passam (a tela precisa mostrá-los)', async () => {
    for (const [status, error] of [
      ['REJECTED', '400: partner 1026 has a gift type list'],
      ['UNCONFIRMED', 'verify_failed: GET timed out'],
      ['STALE', '409 SYNC_FILTER_STALE: … (VERSÃO DE FORA: 12)'],
    ]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({
        ...EMPTY_VIEW,
        published: PUBLISHED,
        push: { ...CONFIRMED_PUSH, status, error },
      })
      await expect(getSyncConfig()).resolves.toMatchObject({ push: { status, error } })
    }
  })

  it('PENDING sem tentativa registrada (sem carimbos) é lido como tal', async () => {
    const pending = { ...NEVER_PUBLISHED, status: 'PENDING', version: 3 }
    vi.mocked(apiRequest).mockResolvedValue({ ...EMPTY_VIEW, published: PUBLISHED, push: pending })
    await expect(getSyncConfig()).resolves.toMatchObject({ push: pending })
  })

  it('seção que não é objeto (nem nula) é erro, não "nenhuma"', async () => {
    for (const bad of [{ draft: 'x' }, { published: 3 }, { push: true }]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({ ...EMPTY_VIEW, ...bad })
      await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
    }
  })

  it('carimbo que só o Date.parse entende ("2024") é erro, não uma data de anos atrás', async () => {
    for (const publishedAt of [
      '2024',
      '1',
      '2026-10-01',
      '2026-10-01T12:00:00+0300',
      '2026-02-30T00:00Z', // o Date.parse rolaria para 02/03
      '2026-10-01T24:30:00Z',
      '',
    ]) {
      vi.mocked(apiRequest).mockResolvedValueOnce({
        ...EMPTY_VIEW,
        published: { ...PUBLISHED, publishedAt },
      })
      await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
    }
  })

  it('versão publicada ausente é erro: todas as comparações de versão partem dela', async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      ...EMPTY_VIEW,
      published: { ...PUBLISHED, version: undefined },
    })
    await expect(getSyncConfig()).rejects.toBeInstanceOf(UnexpectedSyncConfigResponseError)
  })

  it('opção sem tseId canônico ou nome fica de fora; página sem nenhuma opção válida é erro', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [
        { tseId: '153', name: 'Gramado', orphaned: false, tenantName: { x: 1 } },
        { tseId: '154', name: null },
        { id: '155', name: 'Sem tseId' },
      ],
      total: 3,
      limit: 20,
      offset: 0,
    })
    await expect(listSyncConfigOptions('units')).resolves.toMatchObject({
      // Campo próprio que não é texto vira nulo (o picker o renderiza direto).
      items: [{ tseId: '153', name: 'Gramado', tenantName: null }],
      total: 1,
      complete: false,
    })

    // A forma assumida antes do PP-234 (`id`): nenhum item serve.
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ id: '153', name: 'X' }],
      total: 1,
      limit: 20,
      offset: 0,
    })
    await expect(listSyncConfigOptions('tenants')).rejects.toBeInstanceOf(
      UnexpectedSyncConfigResponseError,
    )
  })

  it('resposta inteira (limit ecoado cobre o pedido, total todo devolvido) é marcada completa', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [{ tseId: '7', name: 'A', orphaned: false }],
      total: 1,
      limit: 200,
      offset: 0,
    })
    await expect(
      listSyncConfigOptions('tenants', { search: '7', limit: 200 }),
    ).resolves.toMatchObject({ complete: true })

    // Servidor com teto: pediu 50, ecoou 20 — o que falta pode só não ter vindo.
    vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 0, limit: 20, offset: 0 })
    await expect(listSyncConfigOptions('tenants', { limit: 50 })).resolves.toMatchObject({
      complete: false,
    })
  })

  it('completa conta o `offset`: a última página é completa, a do meio diz que há mais', async () => {
    const items = [{ tseId: '5', name: 'A', orphaned: false }]
    vi.mocked(apiRequest).mockResolvedValueOnce({ items, total: 201, limit: 200, offset: 200 })
    await expect(
      listSyncConfigOptions('units', { search: '5', limit: 200, offset: 200 }),
    ).resolves.toMatchObject({ intact: true, hasMore: false, complete: true, offset: 200 })

    vi.mocked(apiRequest).mockResolvedValueOnce({ items, total: 500, limit: 200, offset: 200 })
    await expect(
      listSyncConfigOptions('units', { search: '5', limit: 200, offset: 200 }),
    ).resolves.toMatchObject({ intact: true, hasMore: true, complete: false })
  })

  it('sem `total`, só uma página incompleta prova o fim; uma cheia pode ter continuação', async () => {
    const items = [
      { tseId: '5', name: 'A', orphaned: false },
      { tseId: '50', name: 'B', orphaned: false },
    ]
    vi.mocked(apiRequest).mockResolvedValueOnce({ items, limit: 2, offset: 0 })
    await expect(listSyncConfigOptions('units', { search: '5', limit: 2 })).resolves.toMatchObject({
      intact: true,
      hasMore: true,
      complete: false,
    })

    vi.mocked(apiRequest).mockResolvedValueOnce({ items, limit: 3, offset: 0 })
    await expect(listSyncConfigOptions('units', { search: '5', limit: 3 })).resolves.toMatchObject({
      intact: true,
      hasMore: false,
      complete: true,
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
      intact: false,
      hasMore: false,
      complete: false,
    })

    // Ex.: 204, ou o index.html do fallback de SPA.
    vi.mocked(apiRequest).mockResolvedValueOnce(undefined)
    await expect(listSyncConfigOptions('partners')).rejects.toBeInstanceOf(
      UnexpectedSyncConfigResponseError,
    )
  })
})
