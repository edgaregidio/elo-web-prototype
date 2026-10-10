import { render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
  testAuthValue,
} from '../test/renderWithProviders'
import { queryKeys } from '../lib/query/query-keys'
import { SyncConfig } from './SyncConfig'
import { MainRoutes } from '../routes'
import {
  getSyncConfig,
  getSyncConfigStatus,
  listSyncConfigOptions,
  processSyncConfig,
  saveSyncConfigDraft,
} from '../features/sync-config/api/sync-config-api'
import { getUser } from '../features/users/api/users-api'
import type {
  SyncConfigOption,
  SyncConfigPush,
  SyncConfigPushStatus,
  SyncConfigRemote,
  SyncConfigView,
  SyncFilterDocument,
} from '../features/sync-config/types/sync-config.types'
import { ApiError, UnreadableResponseError } from '../lib/api/api-error'
import { AuthContext } from '../features/auth/context/auth-context'
import type { User } from '../features/auth/types/auth.types'
import { UnexpectedSyncConfigResponseError } from '../features/sync-config/sync-config-errors'
import { notify } from '../components/@core/CustomToast'
import { PERMISSION_FLAGS } from '../features/auth/permissions/permissions.catalog'
import type { RemotePermissionDefinition } from '../features/auth/permissions/permission-requirement'

vi.mock('../features/sync-config/api/sync-config-api', () => ({
  getSyncConfig: vi.fn(),
  getSyncConfigStatus: vi.fn(),
  saveSyncConfigDraft: vi.fn(),
  processSyncConfig: vi.fn(),
  listSyncConfigOptions: vi.fn(),
}))

// `updatedBy`/`publishedBy` são UUIDs: o nome sai de `GET /users/:id`.
vi.mock('../features/users/api/users-api', () => ({ getUser: vi.fn() }))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Destino do redirecionamento de quem não é superadmin: um stub, para o
// teste do gate não depender das chamadas da lista de vouchers.
vi.mock('./Vouchers', () => ({ Vouchers: () => <h1>Vouchers</h1> }))

const option = (tseId: string, name: string): SyncConfigOption => ({
  tseId,
  name,
  orphaned: false,
})

const NAMES: Record<string, SyncConfigOption[]> = {
  tenants: [
    option('7', 'PORTO ALTO RESORT'),
    option('9', 'GRAMADO PARKS'),
    option('11', 'CALDAS NOVAS'),
  ],
  units: [],
  partners: [option('1026', 'Restaurante Serra'), option('2001', 'Hotel Lago')],
  'gift-types': [option('12', 'Jantar'), option('34', 'Passeio')],
}

const HUGO = '7b0c1f3e-8f62-4c1e-9d2a-0f3f0e9f4a11'

function doc(partial: Partial<SyncFilterDocument> = {}): SyncFilterDocument {
  return { tenants: [], units: [], partners: [], giftTypes: {}, ...partial }
}

const PUBLISHED_DOC = doc({ tenants: ['7', '9'] })

/** Instante recente: um push "pendente" com data fixa no passado já estaria travado. */
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

function push(status: SyncConfigPushStatus, partial: Partial<SyncConfigPush> = {}): SyncConfigPush {
  const attempted = status !== 'NEVER_PUBLISHED' && status !== 'PENDING'
  return {
    status,
    version: status === 'NEVER_PUBLISHED' ? null : 3,
    requestedAt: attempted ? '2026-10-01T12:00:01Z' : null,
    acceptedAt: status === 'CONFIRMED' || status === 'UNCONFIRMED' ? '2026-10-01T12:00:04Z' : null,
    error: null,
    backfillJobs: [],
    ...partial,
  }
}

/**
 * Um push cujo conserto documentado passa por reenviar (`resync`): aceito,
 * mas lá vigora uma versão de FORA — o contador do Elo atrás.
 */
function resendablePush(): SyncConfigPush {
  return push('UNCONFIRMED', {
    error:
      'superseded_by_unknown: VERSÃO DE FORA — versão 12 em vigor lá, maior que qualquer versão publicada pelo Elo (a última é 3)',
  })
}

function draftOf(document: SyncFilterDocument, revision = 2) {
  return { ...document, revision, updatedAt: '2026-10-02T09:00:00Z', updatedBy: HUGO }
}

function publishedOf(
  version: number,
  filter: SyncFilterDocument,
  publishedAt = '2026-10-01T12:00:00Z',
) {
  return { version, filter, publishedAt, publishedBy: HUGO, draftRevision: 2 }
}

/** Processado: o rascunho (o backend o mantém depois de processar) é a versão publicada. */
function processedView(overrides: Partial<SyncConfigView> = {}): SyncConfigView {
  return {
    draft: draftOf(PUBLISHED_DOC),
    published: publishedOf(3, PUBLISHED_DOC),
    draftDiffersFromPublished: false,
    push: push('CONFIRMED'),
    ...overrides,
  }
}

function savedDraftView(document: SyncFilterDocument, revision = 3): SyncConfigView {
  return processedView({
    draft: draftOf(document, revision),
    draftDiffersFromPublished: JSON.stringify(document) !== JSON.stringify(PUBLISHED_DOC),
  })
}

/** Uma versão nova (v4) recém-publicada, com o push ainda pendente. */
function justProcessedView(document: SyncFilterDocument, version = 4): SyncConfigView {
  return {
    draft: draftOf(document, 3),
    published: publishedOf(version, document, minutesAgo(0)),
    draftDiffersFromPublished: false,
    push: push('PENDING', { version }),
  }
}

const EMPTY_VIEW: SyncConfigView = {
  draft: null,
  published: null,
  draftDiffersFromPublished: false,
  push: push('NEVER_PUBLISHED'),
}

/** A leitura ao vivo do gav-tse (`GET /sync-config/status`). */
function remote(partial: Partial<SyncConfigRemote> = {}): SyncConfigRemote {
  return {
    reachable: true,
    refreshing: false,
    present: true,
    version: 3,
    appliedAt: '2026-10-01T12:05:00Z',
    receivedAt: '2026-10-01T12:00:04Z',
    source: 'database',
    matchesPublished: true,
    filter: null,
    error: null,
    readAt: minutesAgo(0),
    ...partial,
  }
}

/**
 * O push que o `/status` traz é o da última publicação do BACKEND — aqui, a
 * da última leitura de `/sync-config` servida (o mesmo banco). Um push fixo
 * contradiria a leitura servida, e a tela relê o que parece atrasado.
 */
async function lastServedPush(): Promise<SyncConfigPush> {
  const last = vi.mocked(getSyncConfig).mock.results.at(-1)
  try {
    const served = last ? ((await last.value) as SyncConfigView | undefined) : undefined
    if (served?.push) return served.push
  } catch {
    // A leitura servida falhou: nada a espelhar.
  }
  return push('NEVER_PUBLISHED')
}

function serveRemote(partial: Partial<SyncConfigRemote> = {}) {
  vi.mocked(getSyncConfigStatus).mockImplementation(async () => ({
    push: await lastServedPush(),
    remote: remote(partial),
  }))
}

const stateBanner = () => screen.getByRole('status', { name: 'Estado da configuração' })
const processButton = () => screen.getByRole('button', { name: 'Processar configuração' })
const statusPanel = () => screen.getByRole('region', { name: 'Status do processamento' })
/** O valor de uma linha do painel de status, pelo rótulo. */
const statusRow = (label: string) =>
  within(statusPanel()).getByText(label).nextElementSibling?.textContent ?? ''

/**
 * O superadmin do recorte global: Pagana COM `canManageGlobalSyncConfig`. Desde
 * o PP-345 a página monta a seção do recorte só para quem pode lê-la (a API
 * exige as duas coisas).
 */
function syncAdmin(overrides: Partial<User> = {}): User {
  return paganaUser({ permissions: ['canManageGlobalSyncConfig'], ...overrides })
}

/**
 * Um QueryClient para os testes que montam o próprio `AuthContext` (troca de
 * usuário): sem o `renderWithProviders`, o catálogo de permissões precisa ser
 * semeado aqui — desde o PP-345 a página consulta `can(...)` para montar a
 * seção do recorte.
 */
function harnessQueryClient(): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData<RemotePermissionDefinition[]>(
    queryKeys.permissions.list(),
    PERMISSION_FLAGS.map((name) => ({
      name,
      scope: 'gav',
      channel: 'web',
      exposesMonetaryTotals: false,
      description: '',
    })),
  )
  return queryClient
}

function renderPage() {
  return renderWithProviders(<SyncConfig />, { user: syncAdmin() })
}

function serveOptions() {
  vi.mocked(listSyncConfigOptions).mockImplementation(async (dimension, params = {}) => {
    const all = NAMES[dimension] ?? []
    // Como a API: a busca casa o nome ou o COMEÇO do id do TSE.
    const term = (params.search ?? '').toLowerCase()
    const items = all.filter(
      (item) => item.name.toLowerCase().includes(term) || item.tseId.startsWith(term),
    )
    return {
      items,
      total: items.length,
      limit: params.limit ?? 20,
      offset: 0,
      intact: true,
      hasMore: false,
      complete: true,
    }
  })
}

describe('SyncConfig', () => {
  beforeEach(() => {
    serveOptions()
    serveRemote()
    vi.mocked(getUser).mockResolvedValue({ name: 'Hugo', login: 'hugo' } as Awaited<
      ReturnType<typeof getUser>
    >)
  })

  afterEach(() => {
    // reset (e não clear): um `mockResolvedValueOnce` não consumido não vaza
    // para o teste seguinte.
    vi.resetAllMocks()
    // A edição não salva sobrevive em sessionStorage; um teste não herda a do outro.
    sessionStorage.clear()
  })

  it('mostra a configuração processada pelos NOMES e o status do último push', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    renderPage()

    expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    expect(screen.getByText('GRAMADO PARKS (9)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Processado — versão 3 publicada')
    expect(within(statusPanel()).getByText('Sucesso')).toBeInTheDocument()
    // A versão em vigor vem da leitura ao vivo (`GET /sync-config/status`).
    await waitFor(() => expect(statusRow('Aplicada no gav-tse')).toMatch(/^v3Valendo desde/))
    // O autor é um UUID na API: na tela, o nome.
    expect(statusRow('Versão publicada')).toMatch(/· Hugo$/)
    // Dimensão vazia é dita por extenso: "todos", nunca "nenhum".
    expect(screen.getByText('Sem restrição: todos os parceiros sincronizam.')).toBeInTheDocument()
    // Nada a processar: o rascunho é a própria versão publicada.
    expect(processButton()).toBeDisabled()
  })

  it('alarga por ID digitado o que o seletor não lista (o Elo só espelha o já admitido)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const saved = savedDraftView(doc({ tenants: ['7', '9', '12'] }))
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(saved)
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    const input = within(tenants).getByRole('textbox', { name: 'ID do TSE de empresa' })
    // Fora da grafia canônica: recusado na hora, nada entra no filtro.
    await user.type(input, '012')
    await user.click(within(tenants).getByRole('button', { name: 'Adicionar empresa pelo ID' }))
    expect(within(tenants).getByText(/só dígitos, sem zero à esquerda/)).toBeInTheDocument()
    // Já na lista: avisado, sem duplicar.
    await user.clear(input)
    await user.type(input, '7')
    await user.click(within(tenants).getByRole('button', { name: 'Adicionar empresa pelo ID' }))
    expect(within(tenants).getByText('O ID 7 já está na lista.')).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '12{Enter}')
    expect(await within(tenants).findByText(/ID 12/)).toBeInTheDocument()
    expect(input).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))
    await waitFor(() =>
      expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc({ tenants: ['7', '9', '12'] }), 2),
    )
  })

  it('lista esvaziada só na tela não diz que "todas sincronizam" (ainda não vale)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Remover GRAMADO PARKS (9)' }))

    expect(
      screen.getByText('Lista vazia: publicada assim, todas as empresas sincronizariam.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Sem restrição: todas as empresas sincronizam.')).toBeNull()
  })

  it('editar e salvar o rascunho NÃO processa nada, e os três estados são distintos', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const saved = savedDraftView(doc({ tenants: ['9'] }))
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(saved)
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))

    // 1. Não salvo: nada a processar até salvar.
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
    expect(processButton()).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    // A revisão lida (2) vai junto: é a precondição do PATCH (PP-315).
    await waitFor(() =>
      expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc({ tenants: ['9'] }), 2),
    )
    // 2. Salvo, mas explicitamente NÃO aplicado.
    expect(await screen.findByText('Rascunho salvo — ainda NÃO aplicado em produção')).toBeVisible()
    expect(processButton()).toBeEnabled()
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(notify.success).toHaveBeenCalledWith(
      'Rascunho salvo',
      expect.stringMatching(/Nada foi aplicado em produção/),
    )
  })

  it('o servidor gravar outro rascunho que o enviado não é anunciado como "salvo"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(doc({ tenants: ['8'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Rascunho salvo diferente do enviado',
        expect.stringMatching(/Confira antes de processar/),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('salvar de volta exatamente o publicado volta a "processado", sem aviso', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['7', '9', '5'] })))
    // O rascunho volta a ser o publicado: o servidor diz que não difere.
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(
      processedView({ draft: draftOf(PUBLISHED_DOC, 4) }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: /^Remover ID 5/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() => expect(saveSyncConfigDraft).toHaveBeenCalledWith(PUBLISHED_DOC, 3))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Rascunho salvo', expect.any(String)),
    )
    expect(notify.warning).not.toHaveBeenCalled()
    expect(stateBanner()).toHaveTextContent('Processado — versão 3 publicada')
  })

  it('estreitar avisa que a limpeza dos dados no Elo continua manual', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))

    const warning = screen.getByRole('alert', { name: 'Aviso de estreitamento' })
    expect(warning).toHaveTextContent('Empresas: PORTO ALTO RESORT (7) deixa(m) de sincronizar.')
    expect(warning).toHaveTextContent(/NÃO são apagados automaticamente/)
    expect(warning).toHaveTextContent(/limpeza continua manual/)
  })

  it('"Processar configuração" pede confirmação explícita antes de chamar a API', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(draft))
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(draft))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))

    // Abrir o modal não processa.
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(dialog).toHaveTextContent(/aplicar as mudanças no gav-tse/)
    // O modal repete o aviso de estreitamento do que vai ser publicado.
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/limpeza continua manual/)
    expect(processSyncConfig).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(processSyncConfig).not.toHaveBeenCalled()

    await user.click(processButton())
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    // Com a revisão CONFERIDA: o backend recusa (409) um rascunho salvo depois dela.
    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 3,
        confirmUnfiltered: false,
        resync: false,
      }),
    )
    expect(processSyncConfig).toHaveBeenCalledTimes(1)
    // 3. Processado; o push ainda está pendente no gav-tse.
    await waitFor(() => expect(stateBanner()).toHaveTextContent('Processado — versão 4 publicada'))
    expect(within(statusPanel()).getByText('Pendente')).toBeInTheDocument()
    expect(screen.getByText(/Aguardando o envio da versão v4 ao gav-tse/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(notify.success).toHaveBeenCalledWith('Processamento iniciado', expect.any(String))
  })

  it('recusa do gav-tse (REJECTED 413) aparece como erro e NÃO oferece reenviar a mesma versão', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('REJECTED', { error: '413: request entity too large' }),
      }),
    )
    serveRemote({ version: 2, matchesPublished: false })
    renderPage()

    expect(
      await within(
        await screen.findByRole('region', { name: 'Status do processamento' }),
      ).findByText('Recusado'),
    ).toBeInTheDocument()
    expect(screen.getByText(/O gav-tse recusou a configuração\./)).toBeInTheDocument()
    // O texto de origem fica recolhido, como detalhe técnico.
    expect(screen.getByText('Detalhe técnico')).toBeInTheDocument()
    // O topo da tela não diz "processado" em verde quando o gav-tse recusou.
    expect(stateBanner()).toHaveTextContent('Versão 3 publicada, mas NÃO aplicada no gav-tse')
    expect(
      screen.getByText(/Corrija \(ou estreite\) o rascunho e processe uma versão nova/),
    ).toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('recusa 400 (REJECTED) oferece reenviar: o conserto pode ter sido no TSE, sem mudar o rascunho', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('REJECTED', {
          error: '400: partner 1026 has a gift type list but is not in `partners`',
        }),
      }),
    )
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(PUBLISHED_DOC))
    const user = userEvent.setup()
    renderPage()

    // O painel e a dica dizem os dois consertos.
    expect(await screen.findAllByText(/se o problema foi corrigido no TSE/)).toHaveLength(2)
    await user.click(processButton())
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))
    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 2,
        confirmUnfiltered: false,
        resync: true,
      }),
    )
  })

  it.each([
    ['UNCONFIRMED', 'filter_absent: GET /tse/admin/sync-filter respondeu 404 depois do 202'],
    ['UNCONFIRMED', 'verify_failed: GET timed out'],
    [
      'UNCONFIRMED',
      'superseded_by_unknown: VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA — lá vigora a versão 2',
    ],
    ['STALE', '409 SYNC_FILTER_STALE: stale (GET respondeu 404 depois do 409 — inconsistente)'],
    ['STALE', '409 SYNC_FILTER_STALE: stale (VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA: lá vigora a 2)'],
  ] as const)(
    '%s em que o backend manda NÃO reprocessar não oferece o reenvio (%s)',
    async (status, error) => {
      vi.mocked(getSyncConfig).mockResolvedValue(processedView({ push: push(status, { error }) }))
      // A leitura ao vivo sem nada a afirmar: uma que mostrasse a publicada em
      // vigor resolveria o `verify_failed` (teste próprio, abaixo).
      serveRemote({ reachable: false, present: null, version: null, matchesPublished: null })
      renderPage()

      await screen.findByText('PORTO ALTO RESORT (7)')
      await waitFor(() => expect(getSyncConfigStatus).toHaveBeenCalled())
      expect(screen.getByText(/processar de novo não resolve, só publicaria/)).toBeInTheDocument()
      expect(screen.getByText(/processar de novo não resolve\.$/)).toBeInTheDocument()
      expect(processButton()).toBeDisabled()
    },
  )

  it('versão aplicada DESCONHECIDA (gav-tse fora do ar) não é anunciada como divergente', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({
      reachable: false,
      present: null,
      version: null,
      appliedAt: null,
      matchesPublished: null,
      error: 'ECONNREFUSED',
    })
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toMatch(
        /^DesconhecidaO gav-tse não respondeu à leitura\./,
      ),
    )
    // O motivo que o backend deu vai recolhido, como diagnóstico.
    expect(statusRow('Aplicada no gav-tse')).toMatch(/ECONNREFUSED/)
    expect(screen.queryByText(/informa a v/)).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('publicada e aceita pelo gav-tse')
  })

  it('a leitura ao vivo que falha deixa a versão em vigor desconhecida, sem derrubar a tela', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(getSyncConfigStatus).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
    )
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toBe(
        'DesconhecidaNão foi possível consultar o gav-tse.',
      ),
    )
    expect(screen.queryByText(/Não foi possível carregar/)).not.toBeInTheDocument()
  })

  it('push confirmado mas o gav-tse informando outra versão é apontado, não verde', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({ version: 2, matchesPublished: false })
    renderPage()

    expect(
      await screen.findByText(/O gav-tse informa a v2, não a v3 publicada por esta tela/),
    ).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('aceita, mas o gav-tse informa outra configuração')
  })

  it('versão recém-publicada sem resposta do gav-tse fica pendente, não verde', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(justProcessedView(PUBLISHED_DOC))
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(within(statusPanel()).getByText('Pendente')).toBeInTheDocument()
    expect(screen.getByText(/Aguardando o envio da versão v4 ao gav-tse/)).toBeInTheDocument()
    expect(within(statusPanel()).queryByText('Sucesso')).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('aguardando o gav-tse aplicar')
    // Sem tentativa registrada, não há "versão enviada" a mostrar.
    expect(within(statusPanel()).queryByText('Versão enviada')).not.toBeInTheDocument()
  })

  it('uma recarga em segundo plano que falha mantém a tela e as edições', async () => {
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    vi.mocked(getSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
    )
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    await waitFor(() => expect(getSyncConfig).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Atualizar status' })).toBeEnabled(),
    )
    expect(screen.queryByText(/Não foi possível carregar/)).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
  })

  it('rascunho salvo que a tela aponta como inválido não pode ser processado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      savedDraftView(doc({ tenants: ['9'], giftTypes: { '1026': [] } })),
    )
    renderPage()

    expect(
      await screen.findByRole('alert', { name: 'Problemas na configuração' }),
    ).toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('push pendente há muito tempo é tratado como travado e libera o reenvio', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        published: publishedOf(3, PUBLISHED_DOC, minutesAgo(90)),
        push: push('PENDING'),
      }),
    )
    serveRemote({ version: 2, matchesPublished: false })
    renderPage()

    expect(await screen.findByText(/Pendente há tempo demais/)).toBeVisible()
    expect(within(statusPanel()).getByText('Travado')).toBeInTheDocument()
    expect(within(statusPanel()).queryByText('Pendente')).not.toBeInTheDocument()
    await waitFor(() => expect(stateBanner()).toHaveTextContent('NÃO aplicada no gav-tse'))
    expect(processButton()).toBeEnabled()
  })

  it('travado sem a versão aplicada conhecida diz "sem confirmação", não "NÃO aplicada"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        published: publishedOf(3, PUBLISHED_DOC, minutesAgo(90)),
        push: push('PENDING'),
      }),
    )
    serveRemote({ reachable: false, version: null, matchesPublished: null })
    renderPage()

    expect(await screen.findByText(/Pendente há tempo demais/)).toBeVisible()
    expect(stateBanner()).toHaveTextContent('sem confirmação de que o gav-tse a aplicou')
    expect(stateBanner()).not.toHaveTextContent('NÃO aplicada')
  })

  it('tirar o último item de uma lista avisa que ela passa a ser TODOS', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Remover GRAMADO PARKS (9)' }))

    expect(screen.getByRole('alert', { name: 'Aviso de alargamento' })).toHaveTextContent(
      'Empresas: passa a sincronizar TODAS as empresas (sem restrição).',
    )
  })

  it('salvar não sobrescreve um rascunho que outro superadmin salvou no meio', async () => {
    const theirs = savedDraftView(doc({ tenants: ['7', '9', '11'] }))
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView()).mockResolvedValue(theirs)
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    // As alterações continuam na tela, ainda não salvas.
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')

    // Salvar de novo é sobrescrever de propósito — sobre a revisão DELES (3),
    // que é a que a releitura acabou de ver.
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))
    await waitFor(() =>
      expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc({ tenants: ['9'] }), 3),
    )
  })

  it('o 409 SYNC_CONFIG_DRAFT_STALE do PATCH — outro salvou ENTRE a releitura e a gravação — é "o rascunho mudou", sem sobrescrever (PP-315)', async () => {
    // A releitura ainda viu a revisão 2 (a base), então o PATCH saiu com
    // `draftRevision: 2`; no meio, outro superadmin salvou a 3. O backend
    // recusa e nada é gravado: a tela relê, mostra o rascunho deles e trata
    // como o conflito que a releitura teria pego um instante antes.
    const theirs = savedDraftView(doc({ tenants: ['7', '9', '11'] }))
    vi.mocked(getSyncConfig)
      // 1. a carga da tela; 2. a releitura antes do PATCH — ainda a base.
      .mockResolvedValueOnce(processedView())
      .mockResolvedValueOnce(processedView())
      // 3. a releitura depois do 409 (e tudo que vier depois): o deles.
      .mockResolvedValue(theirs)
    vi.mocked(saveSyncConfigDraft).mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        code: 'SYNC_CONFIG_DRAFT_STALE',
        responseBody: { statusCode: 409, code: 'SYNC_CONFIG_DRAFT_STALE', message: 'stale' },
      }),
    )
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] }), 4))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).toHaveBeenCalledTimes(1)
    expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc({ tenants: ['9'] }), 2)
    expect(notify.success).not.toHaveBeenCalled()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')

    // Salvar de novo é sobrescrever de propósito, agora sobre a revisão deles.
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))
    await waitFor(() =>
      expect(saveSyncConfigDraft).toHaveBeenLastCalledWith(doc({ tenants: ['9'] }), 3),
    )
  })

  it('o 409 do PATCH sem conseguir reler ainda diz que nada foi gravado — nunca "pode ter sido aplicada"', async () => {
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(processedView())
      .mockResolvedValueOnce(processedView())
      .mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
      )
      .mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        code: 'SYNC_CONFIG_DRAFT_STALE',
        responseBody: { statusCode: 409, code: 'SYNC_CONFIG_DRAFT_STALE', message: 'stale' },
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/nada foi gravado/),
      ),
    )
    expect(vi.mocked(notify.error).mock.calls[0][1]).not.toMatch(/pode ter sido aplicada/)
  })

  it('não abre a confirmação se o rascunho mudou no servidor desde que a tela carregou', async () => {
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(savedDraftView(doc({ tenants: ['9'] })))
      .mockResolvedValue(savedDraftView(doc({ tenants: ['11'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(processSyncConfig).not.toHaveBeenCalled()
    // A tela agora mostra o rascunho atual.
    expect(await screen.findByText('CALDAS NOVAS (11)')).toBeInTheDocument()
  })

  it('não processa de novo o que outro superadmin acabou de processar', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(savedDraftView(draft))
      // Mesmo rascunho (mesma revisão), mas outro publicou a v4.
      .mockResolvedValue(justProcessedView(draft))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('edições que se anulam voltam a acompanhar o rascunho do servidor', async () => {
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /CALDAS NOVAS/ }))
    await user.click(screen.getByRole('button', { name: 'Remover CALDAS NOVAS (11)' }))
    expect(stateBanner()).toHaveTextContent('Processado')

    // Outro superadmin salva; a tela, sem edição pendente, acompanha.
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['7'] })))
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent('Rascunho salvo — ainda NÃO aplicado'),
    )
    expect(screen.queryByText('GRAMADO PARKS (9)')).not.toBeInTheDocument()
  })

  it('confirma contra o rascunho CONFERIDO ao abrir o modal, mesmo que a tela recarregue', async () => {
    const seen = savedDraftView(doc({ tenants: ['9'] }))
    const theirs = savedDraftView(doc({ tenants: ['11'] }))
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(seen) // carga
      .mockResolvedValueOnce(seen) // conferência ao abrir
      .mockResolvedValue(theirs) // recarga com o modal aberto, e a conferência ao confirmar
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await screen.findByRole('dialog', { name: 'Processar configuração?' })
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))
    expect(await screen.findByText('CALDAS NOVAS (11)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reenviar um envio não confirmado é o POST com `resync`, sem regravar o rascunho', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView({ push: resendablePush() }))
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(PUBLISHED_DOC))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 2,
        confirmUnfiltered: false,
        resync: true,
      }),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Processamento iniciado', expect.any(String)),
    )
  })

  it('STALE (409 obsoleto) também oferece o reenvio, com o detalhe da releitura', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('STALE', { error: '409 SYNC_FILTER_STALE: … (VERSÃO DE FORA: 12)' }),
      }),
    )
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(within(statusPanel()).getByText('Obsoleto')).toBeInTheDocument()
    expect(within(statusPanel()).getByText(/contador de versões do Elo/)).toBeInTheDocument()
    expect(screen.getByText(/VERSÃO DE FORA: 12/)).toBeInTheDocument()
    expect(screen.getByText(/reposicione-o \(runbook\) e só então processe/)).toBeInTheDocument()
    expect(processButton()).toBeEnabled()
  })

  it('CONFIRMED com ressalva em `error` continua sucesso — a ressalva aparece como nota, não erro', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('CONFIRMED', {
          error:
            'aceite reconhecido num 409 STALE_SYNC_FILTER_VERSION: o 202 original se perdeu, e com ele os ids dos backfillJobs. Confira no log do gav-tse se o backfill começou',
        }),
      }),
    )
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(within(statusPanel()).getByText('Sucesso')).toBeInTheDocument()
    expect(screen.queryByText(/recusou a configuração/)).not.toBeInTheDocument()
    expect(screen.queryByText(/não confirmou|Não confirmado/)).not.toBeInTheDocument()
    expect(processButton()).toBeDisabled()
    // A ressalva (os jobs de backfill perdidos) e o como conferir: só o detalhe os tem.
    expect(
      within(statusPanel()).getByText(/os jobs de backfill desse envio não são conhecidos/),
    ).toBeInTheDocument()
    expect(within(statusPanel()).getByText(/o 202 original se perdeu/)).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent(/aceita pelo gav-tse/)
    expect(stateBanner()).toHaveTextContent(/ressalva sobre o backfill/)
  })

  it('verify_failed resolvido pela leitura ao vivo não apaga a ressalva dos jobs de backfill desconhecidos', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('UNCONFIRMED', {
          error:
            'verify_failed: 429 Too Many Requests · backfillJobs DESCONHECIDOS: o corpo do 202 veio ilegível — os ids dos jobs se perderam. Confira no log do gav-tse se o backfill começou',
        }),
      }),
    )
    serveRemote()
    renderPage()

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent('versão 3 publicada e em vigor no gav-tse'),
    )
    expect(stateBanner()).toHaveTextContent(/ressalva sobre o backfill/)
    expect(
      within(statusPanel()).getByText(/os jobs de backfill desse envio não são conhecidos/),
    ).toBeInTheDocument()
    // O detalhe aparece uma vez só (na nota do em vigor), não repetido na ressalva.
    expect(within(statusPanel()).getAllByText('Detalhe técnico')).toHaveLength(1)
  })

  it('verify_failed sem a nota de backfill não ganha a ressalva', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('UNCONFIRMED', { error: 'verify_failed: 429 Too Many Requests' }),
      }),
    )
    serveRemote()
    renderPage()

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent('versão 3 publicada e em vigor no gav-tse'),
    )
    expect(stateBanner()).not.toHaveTextContent(/ressalva/)
    expect(screen.queryByText(/jobs de backfill desse envio/)).not.toBeInTheDocument()
  })

  it('confirmado e ainda sem passe do gav-tse diz que a versão ainda não passou a valer', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({ push: push('CONFIRMED', { backfillJobs: [{ id: 'j1' }, { id: 'j2' }] }) }),
    )
    serveRemote({ appliedAt: null })
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toBe('v3Recebida; ainda não passou a valer'),
    )
    expect(statusRow('Jobs de backfill')).toBe('2')
    expect(stateBanner()).toHaveTextContent('aceita pelo gav-tse')
  })

  it('a edição não salva volta ao reabrir a tela (navegação interna)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    const first = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    first.unmount()
    renderPage()

    await screen.findByText('GRAMADO PARKS (9)')
    expect(screen.queryByText('PORTO ALTO RESORT (7)')).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
  })

  it('outro superadmin na mesma aba não herda a edição não salva', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    const first = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    first.unmount()
    renderWithProviders(<SyncConfig />, { user: syncAdmin({ id: 'outro-superadmin' }) })

    expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Processado')
  })

  it('troca de usuário com a tela aberta não leva a edição do anterior', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const queryClient = harnessQueryClient()
    // O mesmo componente montado, com o usuário da sessão trocado por fora.
    function Harness() {
      const [current, setCurrent] = useState<User>(syncAdmin())
      return (
        <QueryClientProvider client={queryClient}>
          <AuthContext.Provider value={testAuthValue(current)}>
            <button onClick={() => setCurrent(syncAdmin({ id: 'outro-superadmin' }))}>
              trocar usuário
            </button>
            <SyncConfig />
          </AuthContext.Provider>
        </QueryClientProvider>
      )
    }
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')

    await user.click(screen.getByRole('button', { name: 'trocar usuário' }))

    expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Processado')
    expect(sessionStorage.getItem('pagana:sync-config:local-edit:outro-superadmin')).toBeNull()
  })

  it('troca de usuário fecha a confirmação aberta pelo anterior', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const queryClient = harnessQueryClient()
    function Harness() {
      const [current, setCurrent] = useState<User>(syncAdmin())
      return (
        <QueryClientProvider client={queryClient}>
          <AuthContext.Provider value={testAuthValue(current)}>
            <button onClick={() => setCurrent(syncAdmin({ id: 'outro-superadmin' }))}>
              trocar usuário
            </button>
            <SyncConfig />
          </AuthContext.Provider>
        </QueryClientProvider>
      )
    }
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'trocar usuário' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('edição guardada igual ao rascunho do servidor volta a acompanhar o servidor', async () => {
    sessionStorage.setItem(
      'pagana:sync-config:local-edit:test-user-id',
      JSON.stringify({ document: PUBLISHED_DOC, base: doc({ tenants: ['7'] }) }),
    )
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(stateBanner()).toHaveTextContent('Processado')

    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['11'] })))
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    expect(await screen.findByText('CALDAS NOVAS (11)')).toBeInTheDocument()
  })

  it('"Atualizar status" que falha avisa e marca o painel como desatualizado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    vi.mocked(getSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
    )
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Não foi possível atualizar', expect.any(String)),
    )
    expect(within(statusPanel()).getByText(/A última atualização falhou/)).toBeInTheDocument()
  })

  it('o reenvio não apaga um rascunho que outro superadmin salvou no meio', async () => {
    const failedPush = processedView({ push: resendablePush() })
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(failedPush) // carga
      .mockResolvedValueOnce(failedPush) // conferência ao abrir
      .mockResolvedValue(savedDraftView(doc({ tenants: ['11'] }))) // conferência ao confirmar
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('o reenvio não republica uma versão antiga sobre uma mais nova de outro superadmin', async () => {
    const failedPush = processedView({ push: resendablePush() })
    // Outro superadmin reenviou antes: a v4, de mesmo conteúdo.
    const newer = processedView({
      published: publishedOf(4, PUBLISHED_DOC, minutesAgo(0)),
      push: push('PENDING', { version: 4 }),
    })
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(failedPush) // carga
      .mockResolvedValueOnce(failedPush) // conferência ao abrir
      .mockResolvedValue(newer) // conferência ao confirmar: outro processou a v4
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('não processa um rascunho novo com o envio da versão anterior ainda a caminho', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...savedDraftView(doc({ tenants: ['9'] })),
      published: publishedOf(3, PUBLISHED_DOC, minutesAgo(2)),
      push: push('PENDING'),
    })
    renderPage()

    expect(await screen.findByText(/O envio da versão anterior ainda está a caminho/)).toBeVisible()
    expect(processButton()).toBeDisabled()
  })

  it('resposta fora do formato conhecido para a tela, sem mostrar "sem restrição"', async () => {
    vi.mocked(getSyncConfig).mockRejectedValue(
      new UnexpectedSyncConfigResponseError('draft sem documento válido'),
    )
    renderPage()

    expect(
      await screen.findByText(/formato que esta tela não reconhece\. Nada foi alterado/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Sem restrição/)).not.toBeInTheDocument()
  })

  it('no estado vazio, salvar grava explicitamente o filtro vazio (tudo)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(EMPTY_VIEW)
    vi.mocked(saveSyncConfigDraft).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: { ...doc(), revision: 1, updatedAt: minutesAgo(0), updatedBy: null },
      draftDiffersFromPublished: true,
    })
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText(/Nada salvo ainda/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    // Sem rascunho no servidor, a precondição é a revisão 0 (PP-315).
    await waitFor(() => expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc(), 0))
    expect(await screen.findByText('Rascunho salvo — ainda NÃO aplicado em produção')).toBeVisible()
  })

  it('processar sem versão nova na resposta não anuncia sucesso', async () => {
    const saved = savedDraftView(doc({ tenants: ['9'] }))
    vi.mocked(getSyncConfig).mockResolvedValue(saved)
    // Idempotente por conteúdo: o servidor devolve a mesma visão (ainda v3).
    vi.mocked(processSyncConfig).mockResolvedValue(saved)
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Nenhuma versão nova publicada',
        expect.any(String),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('com a versão publicada não confirmada no gav-tse, os avisos dizem que a base é incerta', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...savedDraftView(doc({ tenants: ['7', '9'], units: ['153'] })),
      push: push('REJECTED', { error: '400: x' }),
    })
    serveRemote({ version: 2, matchesPublished: false })
    renderPage()

    await screen.findByRole('note', { name: 'Base dos avisos não confirmada' })
    await waitFor(() =>
      expect(
        screen.getByRole('note', { name: 'Base dos avisos não confirmada' }),
      ).toHaveTextContent('não confirma aplicada (ele informa a v2)'),
    )
  })

  it('a primeira publicação avisa que substitui o filtro que o gav-tse usa hoje', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: { ...doc({ tenants: ['7'] }), revision: 1, updatedAt: minutesAgo(1), updatedBy: null },
      draftDiffersFromPublished: true,
    })
    // Antes da primeira publicação o gav-tse segue com o secret (versão 0).
    serveRemote({ version: 0, source: 'secret', matchesPublished: null })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })

    expect(within(dialog).getByRole('note', { name: 'Primeira publicação' })).toHaveTextContent(
      'SUBSTITUI o filtro que o gav-tse usa hoje',
    )
  })

  it('409 SYNC_CONFIG_DRAFT_STALE diz que nada foi publicado e recarrega a tela', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    vi.mocked(processSyncConfig).mockRejectedValueOnce(
      new ApiError({
        message: 'O rascunho mudou desde a leitura',
        status: 409,
        code: 'SYNC_CONFIG_DRAFT_STALE',
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao processar',
        expect.stringMatching(/salvo de novo depois da sua conferência, e nada foi publicado/),
      ),
    )
    // A tela relê o estado real (carga + conferência ao abrir + ao confirmar + recarga).
    await waitFor(() => expect(getSyncConfig).toHaveBeenCalledTimes(4))
  })

  it('publicar o filtro todo vazio avisa no modal e vai com `confirmUnfiltered`', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc()))
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(doc()))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(within(dialog).getByRole('alert', { name: 'Filtro sem restrição' })).toHaveTextContent(
      /TODO o TSE/,
    )

    await user.click(within(dialog).getByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 3,
        confirmUnfiltered: true,
        resync: false,
      }),
    )
  })

  it('mostra quem salvou o rascunho pelo NOME; autor ilegível some, sem o UUID cru', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const first = renderPage()

    await waitFor(() => expect(stateBanner()).toHaveTextContent(/por Hugo\./))
    expect(getUser).toHaveBeenCalledWith(HUGO)
    first.unmount()

    vi.mocked(getUser).mockRejectedValue(new ApiError({ message: 'x', status: 403 }))
    renderWithProviders(<SyncConfig />, { user: syncAdmin({ id: 'outro-superadmin' }) })
    await screen.findByText('Rascunho salvo — ainda NÃO aplicado em produção')
    await waitFor(() => expect(getUser).toHaveBeenCalledTimes(2))
    expect(stateBanner()).not.toHaveTextContent(' por ')
    expect(document.body).not.toHaveTextContent(HUGO)
  })

  it('sem rascunho no servidor, o reenvio pede salvar antes (o POST exige a revisão)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({ draft: null, push: resendablePush() }),
    )
    renderPage()

    expect(
      await screen.findByText(/salve a configuração como rascunho para poder reenviá-la/),
    ).toBeInTheDocument()
    expect(processButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled()
  })

  it('resposta ilegível DEPOIS de salvar não afirma que nada mudou', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockRejectedValue(
      new UnexpectedSyncConfigResponseError('draft sem documento válido'),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
  })

  it('falha de servidor no processamento não afirma que nada foi publicado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    vi.mocked(processSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 504', status: 504 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Resultado incerto',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
  })

  it('POST respondido 2xx com corpo ilegível é resultado incerto, nunca "nada foi publicado"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    vi.mocked(processSyncConfig).mockRejectedValueOnce(
      new UnreadableResponseError({ status: 202, message: 'corpo HTML num 202' }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Resultado incerto',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
    expect(notify.error).not.toHaveBeenCalledWith(
      'Erro ao processar',
      expect.stringMatching(/Nada foi publicado/),
    )
  })

  it('salvar o filtro vazio com conflito não fala de alterações que o operador não fez', async () => {
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(EMPTY_VIEW)
      .mockResolvedValue(savedDraftView(doc({ tenants: ['11'] })))
    const user = userEvent.setup()
    renderPage()

    await screen.findByText(/Nada salvo ainda/)
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'O rascunho mudou',
        expect.stringMatching(/Nada foi gravado/),
      ),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
  })

  it('clicar duas vezes em confirmar dispara um processamento só', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(draft))
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(draft))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const confirm = await screen.findByRole('button', { name: 'Sim, processar e aplicar' })
    await user.dblClick(confirm)

    await waitFor(() => expect(processSyncConfig).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(processSyncConfig).toHaveBeenCalledTimes(1)
  })

  it('versão nova publicada: a leitura ao vivo é pedida de novo UMA vez (duas cairiam no "consultando")', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(draft))
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(draft))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await waitFor(() => expect(getSyncConfigStatus).toHaveBeenCalledTimes(1))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() => expect(processSyncConfig).toHaveBeenCalled())
    await waitFor(() => expect(getSyncConfigStatus).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(stateBanner()).toHaveTextContent(/versão 4 publicada/))
    expect(getSyncConfigStatus).toHaveBeenCalledTimes(2)
  })

  it('salvar o que o servidor já tem não é relatado como conflito', async () => {
    // Uma gravação anterior chegou, mas a resposta se perdeu: o servidor já tem o documento.
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(processedView())
      .mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Rascunho já salvo', expect.any(String)),
    )
    expect(notify.warning).not.toHaveBeenCalled()
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
  })

  it('falha de servidor ao salvar diz que a gravação pode ter chegado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 504', status: 504 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
  })

  it('falha na releitura antes de salvar diz que nada foi gravado', async () => {
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(processedView())
      .mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
      )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/Nada foi gravado/),
      ),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
  })

  it('a primeira versão publicada conta como nova mesmo que seja a v0', async () => {
    const draft = doc({ tenants: ['7'] })
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: { ...draft, revision: 1, updatedAt: minutesAgo(1), updatedBy: null },
      draftDiffersFromPublished: true,
    })
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(draft, 0))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Processamento iniciado', expect.any(String)),
    )
  })

  it('gav-tse numa versão mais nova que a publicada é apontado, nunca verde', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({ version: 10, matchesPublished: false })
    renderPage()

    expect(await screen.findByText(/mais nova que a v3 publicada/)).toBeInTheDocument()
    expect(stateBanner()).not.toHaveTextContent('aceita pelo gav-tse')
  })

  it('o modal de reenvio diz que é reenvio, não um rascunho novo', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView({ push: resendablePush() }))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })

    expect(dialog).toHaveTextContent(/reenviar a versão publicada ao gav-tse/)
    // O conserto deste caso é o contador: o modal diz a pré-condição antes.
    expect(within(dialog).getByRole('alert', { name: 'Contador de versões' })).toHaveTextContent(
      /Só confirme depois de reposicioná-lo/,
    )
    expect(dialog).not.toHaveTextContent(/publicar o rascunho salvo/)
  })

  it('push confirmado com o gav-tse numa versão MAIS NOVA não aparece em verde', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({ version: 7, matchesPublished: false })
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    await waitFor(() => expect(stateBanner()).toHaveTextContent('o gav-tse informa a v7'))
    expect(stateBanner()).not.toHaveTextContent('aceita pelo gav-tse')
    expect(screen.queryByText(/recusou/)).not.toBeInTheDocument()
  })

  it('gav-tse adiante: o painel manda reposicionar o contador, e o modal do rascunho novo também', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    serveRemote({ version: 10, matchesPublished: false })
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText(/mais nova que a v3 publicada/)).toHaveTextContent(
      /Reposicione o contador acima da v10/,
    )
    expect(screen.getByText(/reposicione-o \(runbook\) antes de processar/)).toBeInTheDocument()

    await user.click(processButton())
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(dialog).toHaveTextContent(/publicar o rascunho salvo/)
    expect(within(dialog).getByRole('alert', { name: 'Contador de versões' })).toHaveTextContent(
      /recusa a versão nova como obsoleta/,
    )
  })

  it('push que muda com o modal aberto: nada é enviado até o operador ver o aviso novo', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(draft))
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(draft))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(within(dialog).queryByRole('alert', { name: 'Contador de versões' })).toBeNull()

    // Mesmo rascunho, mesma revisão, mesma versão — mas o push da v3 voltou
    // STALE com o contador do Elo atrás.
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...savedDraftView(draft),
      push: push('STALE', {
        error:
          '409 STALE_SYNC_FILTER_VERSION: not newer (VERSÃO DE FORA: lá vigora a versão 12, maior que qualquer versão publicada pelo Elo (a última é 3))',
      }),
    })
    await user.click(within(dialog).getByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O status do envio mudou', expect.any(String)),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(
      within(screen.getByRole('dialog', { name: 'Processar configuração?' })).getByRole('alert', {
        name: 'Contador de versões',
      }),
    ).toBeInTheDocument()

    // Visto o aviso, confirmar de novo envia.
    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))
    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 3,
        confirmUnfiltered: false,
        resync: false,
      }),
    )
  })

  it('reenvio cujo motivo muda com o modal aberto (travado → recusado): nada é enviado sem o aviso', async () => {
    const stuck = processedView({
      published: publishedOf(3, PUBLISHED_DOC, minutesAgo(90)),
      push: push('PENDING'),
    })
    vi.mocked(getSyncConfig).mockResolvedValue(stuck)
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(PUBLISHED_DOC))
    serveRemote({ version: 2, matchesPublished: false })
    const user = userEvent.setup()
    renderPage()

    await screen.findByText(/Pendente há tempo demais/)
    await user.click(processButton())
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(dialog).toHaveTextContent(/reenviar a versão publicada ao gav-tse/)
    expect(within(dialog).queryByRole('alert', { name: 'Versão recusada' })).toBeNull()

    // O push travado voltou recusado (400): reenviar continua possível, mas
    // só adianta com o problema corrigido no TSE — o operador precisa ver.
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...stuck,
      push: push('REJECTED', {
        error: '400: SYNC_FILTER_INVALID: partner 1026 has a gift type list',
      }),
    })
    await user.click(within(dialog).getByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O status do envio mudou', expect.any(String)),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(
      within(screen.getByRole('dialog', { name: 'Processar configuração?' })).getByRole('alert', {
        name: 'Versão recusada',
      }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))
    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 2,
        confirmUnfiltered: false,
        resync: true,
      }),
    )
  })

  it('primeira publicação com o gav-tse já num documento v5: painel, dica e modal mandam reposicionar o contador', async () => {
    const first = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: draftOf(first, 1),
    })
    serveRemote({ version: 5, matchesPublished: null })
    const user = userEvent.setup()
    renderPage()

    expect(
      await screen.findByText(/Nenhuma versão foi publicada por esta tela, mas/),
    ).toHaveTextContent(/Reposicione o contador acima da v5/)
    expect(screen.getByText(/reposicione-o \(runbook\) antes de processar/)).toBeInTheDocument()

    await user.click(processButton())
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(within(dialog).getByRole('alert', { name: 'Contador de versões' })).toHaveTextContent(
      /recusa a versão nova como obsoleta/,
    )
  })

  it('estado vazio com o gav-tse já num documento v5: o banner não afirma o filtro de ambiente', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(EMPTY_VIEW)
    serveRemote({ version: 5, matchesPublished: null })
    renderPage()

    await waitFor(() => expect(stateBanner()).toHaveTextContent(/já tem em vigor a v5/))
    expect(stateBanner()).not.toHaveTextContent(/configuração de ambiente/)
    expect(screen.getByText(/Nenhuma versão foi publicada por esta tela, mas/)).toBeInTheDocument()
  })

  it('estado vazio: o filtro de ambiente só é afirmado com o gav-tse devolvendo o secret (v0)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(EMPTY_VIEW)
    serveRemote({ version: 0, source: 'secret', matchesPublished: null })
    renderPage()

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent(
        'O gav-tse usa hoje o filtro da configuração de ambiente',
      ),
    )
  })

  it('estado vazio com o gav-tse inalcançável: o banner não afirma o filtro de ambiente', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(EMPTY_VIEW)
    serveRemote({
      reachable: false,
      present: null,
      version: null,
      appliedAt: null,
      receivedAt: null,
      source: null,
      matchesPublished: null,
      error: 'ECONNREFUSED',
    })
    renderPage()

    await waitFor(() => expect(statusRow('Aplicada no gav-tse')).toMatch(/não respondeu à leitura/))
    expect(stateBanner()).toHaveTextContent(/se nenhum outro lhe foi enviado/)
    expect(stateBanner()).not.toHaveTextContent(/usa hoje o filtro da configuração de ambiente/)
  })

  it('primeira publicação com um documento lá (source: database) de versão ilegível: painel, dica e modal mandam resolver o GET antes do contador', async () => {
    const first = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...EMPTY_VIEW,
      draft: draftOf(first, 1),
    })
    serveRemote({
      present: true,
      version: null,
      appliedAt: null,
      receivedAt: null,
      source: 'database',
      matchesPublished: null,
      error: 'version ilegível no GET',
    })
    const user = userEvent.setup()
    renderPage()

    expect(
      await screen.findByText(/Nenhuma versão foi publicada por esta tela, mas/),
    ).toHaveTextContent(/versão que o GET devolve ilegível.*Resolva o GET com o time do gav-tse/)
    expect(statusPanel()).not.toHaveTextContent(/vnull/)
    expect(screen.getByText(/resolva o GET com o time do gav-tse/)).toBeInTheDocument()

    await user.click(processButton())
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    const alert = within(dialog).getByRole('alert', { name: 'Contador de versões' })
    expect(alert).toHaveTextContent(/a versão em vigor lá é ilegível/)
    expect(alert).toHaveTextContent(
      /\(ver o runbook\): sem isso, o gav-tse recusa a versão nova como obsoleta/,
    )
  })

  it('primeira publicação: o motivo do contador atrás muda com o modal aberto (legível ↔ ilegível) — nada é enviado sem o conserto novo', async () => {
    const first = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue({ ...EMPTY_VIEW, draft: draftOf(first, 1) })
    vi.mocked(processSyncConfig).mockResolvedValue(justProcessedView(first))
    const readable = {
      present: true,
      version: 5,
      source: 'database' as const,
      matchesPublished: null,
    }
    const unreadable = { ...readable, version: null, error: 'version ilegível no GET' }
    serveRemote(readable)
    const queryClient = createTestQueryClient()
    const user = userEvent.setup()
    renderWithProviders(<SyncConfig />, { user: syncAdmin(), queryClient })
    const reread = async (partial: Partial<SyncConfigRemote>) => {
      serveRemote(partial)
      await queryClient.refetchQueries({ queryKey: queryKeys.syncConfig.status() })
    }
    const counterAlert = () =>
      within(screen.getByRole('dialog', { name: 'Processar configuração?' })).getByRole('alert', {
        name: 'Contador de versões',
      })

    await screen.findByText(/o gav-tse já tem a v5 em/)
    await user.click(processButton())
    await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(counterAlert()).toHaveTextContent(/reposicioná-lo acima da versão em vigor lá/)

    // Com o modal aberto, a leitura de lá fica ilegível: o conserto dito muda
    // (e o aviso fala da leitura: nada publicado, não há envio que mude).
    await reread(unreadable)
    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'A leitura do gav-tse mudou',
        // A mesma v5 lá, agora ilegível: muda a LEITURA, não (necessariamente) a versão.
        expect.stringMatching(/^A leitura da versão em vigor no gav-tse mudou/),
      ),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(counterAlert()).toHaveTextContent(/a versão em vigor lá é ilegível/)

    // E de volta: legível de novo, o modal volta ao conserto do contador.
    vi.mocked(notify.warning).mockClear()
    await reread(readable)
    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('A leitura do gav-tse mudou', expect.any(String)),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(counterAlert()).not.toHaveTextContent(/ilegível/)
    expect(counterAlert()).toHaveTextContent(/reposicioná-lo acima da versão em vigor lá/)

    // Visto o aviso, confirmar de novo envia.
    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))
    await waitFor(() =>
      expect(processSyncConfig).toHaveBeenCalledWith({
        draftRevision: 1,
        confirmUnfiltered: false,
        resync: false,
      }),
    )
  })

  it('estado vazio com um documento lá (source: database) de versão ilegível: o banner não oferece o filtro de ambiente', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(EMPTY_VIEW)
    serveRemote({
      present: true,
      version: null,
      appliedAt: null,
      receivedAt: null,
      source: 'database',
      matchesPublished: null,
      error: 'version ilegível no GET',
    })
    renderPage()

    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toMatch(/devolveu uma versão ilegível/),
    )
    expect(stateBanner()).toHaveTextContent(/já tem em vigor um filtro enviado a ele/)
    expect(stateBanner()).not.toHaveTextContent(/configuração de ambiente|vnull/)
    // O "veja no painel o que fazer" tem o que fazer lá.
    expect(screen.getByText(/Nenhuma versão foi publicada por esta tela, mas/)).toHaveTextContent(
      /Resolva o GET com o time do gav-tse e, com a versão legível, reposicione o contador/,
    )
  })

  it('conferência que não leu (verify_failed) com a leitura ao vivo mostrando a publicada: em vigor, nada a investigar', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('UNCONFIRMED', { error: 'verify_failed: 429 Too Many Requests' }),
      }),
    )
    serveRemote()
    renderPage()

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent('versão 3 publicada e em vigor no gav-tse'),
    )
    expect(within(statusPanel()).getByText('Em vigor (leitura ao vivo)')).toBeInTheDocument()
    expect(
      within(statusPanel()).getByText(/a leitura atual mostra esta versão/),
    ).toBeInTheDocument()
    expect(within(statusPanel()).getByText('Detalhe técnico')).toBeInTheDocument()
    expect(screen.queryByText(/processar de novo não resolve/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Não confirmado/)).not.toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('status de uma publicação MAIS NOVA que a da tela (outra aba processou): relê a tela, sem "contador atrás"', async () => {
    const next = doc({ tenants: ['9'] })
    const newer = {
      ...justProcessedView(next),
      push: push('UNCONFIRMED', { version: 4, error: 'verify_failed: timeout' }),
    }
    // A tela leu a v3; o status (polling do "consultando", outra consulta)
    // já foi calculado contra a v4, que vigora lá.
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView()).mockResolvedValue(newer)
    vi.mocked(getSyncConfigStatus).mockResolvedValue({
      push: newer.push,
      remote: remote({ version: 4, matchesPublished: true }),
    })
    renderPage()

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent('versão 4 publicada e em vigor no gav-tse'),
    )
    expect(getSyncConfig).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/contador de versões do Elo está atrás/)).not.toBeInTheDocument()
  })

  it('gav-tse sem a rota de leitura (404): o painel diz por que a versão é desconhecida', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({
      reachable: true,
      present: false,
      version: null,
      appliedAt: null,
      matchesPublished: null,
      error:
        'gav-tse respondeu 404 em GET /tse/admin/sync-filter: esta versão do gav-tse não tem a rota',
    })
    renderPage()

    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toMatch(/não tem a rota de leitura \(404\)/),
    )
    expect(statusRow('Aplicada no gav-tse')).toMatch(/respondeu 404 em GET/)
  })

  it('status de outra publicação, com a tela ainda relendo: nada é julgado contra a versão errada', async () => {
    // A tela leu a v3. Outra aba publicou a v5 (push a caminho) e lá ainda
    // vigora a v4: contra a v3 da tela, "v4 > v3" seria um falso contador
    // atrás. A releitura da tela fica pendurada — é a janela entre as duas.
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(processedView())
      .mockReturnValue(new Promise(() => {}))
    vi.mocked(getSyncConfigStatus).mockResolvedValue({
      push: push('PENDING', { version: 5 }),
      remote: remote({ version: 4, matchesPublished: false }),
    })
    renderPage()

    await waitFor(() => expect(getSyncConfig).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toMatch(/de outra versão publicada; atualizando/),
    )
    expect(screen.queryByText(/contador de versões do Elo está atrás/)).not.toBeInTheDocument()
    expect(stateBanner()).not.toHaveTextContent('o gav-tse informa')
    expect(stateBanner()).toHaveTextContent('versão 3 publicada e aceita pelo gav-tse')
  })

  it('status pedido antes da publicação que a tela mostra: relido, e não julgado até lá', async () => {
    // A tela leu a v4, confirmada; o status da montagem saiu antes dela e
    // ainda diz v3 — com um conteúdo que não confere com a v3. Contra a v4
    // seria um falso "o gav-tse informa outra configuração".
    const v4 = processedView({
      published: publishedOf(4, PUBLISHED_DOC),
      push: push('CONFIRMED', { version: 4 }),
    })
    vi.mocked(getSyncConfig).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(v4), 20)),
    )
    vi.mocked(getSyncConfigStatus)
      .mockResolvedValueOnce({
        push: push('CONFIRMED'),
        remote: remote({ version: 3, matchesPublished: false }),
      })
      .mockReturnValue(new Promise(() => {}))
    renderPage()

    await waitFor(() => expect(getSyncConfigStatus).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(statusRow('Aplicada no gav-tse')).toMatch(/de outra versão publicada; atualizando/),
    )
    expect(stateBanner()).toHaveTextContent('versão 4 publicada e aceita pelo gav-tse')
    expect(screen.queryByText(/não a v4 publicada/)).not.toBeInTheDocument()
  })

  it('status ainda atrás depois de relido não vira laço de releituras', async () => {
    const v4 = processedView({
      published: publishedOf(4, PUBLISHED_DOC),
      push: push('CONFIRMED', { version: 4 }),
    })
    vi.mocked(getSyncConfig).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(v4), 20)),
    )
    vi.mocked(getSyncConfigStatus).mockResolvedValue({
      push: push('CONFIRMED'),
      remote: remote({ version: 3, matchesPublished: true }),
    })
    renderPage()

    await waitFor(() => expect(getSyncConfigStatus).toHaveBeenCalledTimes(2))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(getSyncConfigStatus).toHaveBeenCalledTimes(2)
  })

  it('status ainda atrás depois de relido não é relido de novo quando a tela recarrega a MESMA versão', async () => {
    // A tela recarregar (polling, ou a resposta de um salvar) com a mesma v4
    // não faz do status já relido um "pedido antes": senão cada recarga da
    // tela seria mais uma leitura do gav-tse.
    const v4 = processedView({
      published: publishedOf(4, PUBLISHED_DOC),
      push: push('CONFIRMED', { version: 4 }),
    })
    vi.mocked(getSyncConfig).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(v4), 20)),
    )
    vi.mocked(saveSyncConfigDraft).mockResolvedValue({
      ...v4,
      draft: draftOf(doc({ tenants: ['9'] }), 3),
      draftDiffersFromPublished: true,
    })
    vi.mocked(getSyncConfigStatus).mockResolvedValue({
      push: push('CONFIRMED'),
      remote: remote({ version: 3, matchesPublished: true }),
    })
    const user = userEvent.setup()
    renderPage()

    await waitFor(() => expect(getSyncConfigStatus).toHaveBeenCalledTimes(2))
    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))
    expect(await screen.findByText('Rascunho salvo — ainda NÃO aplicado em produção')).toBeVisible()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(getSyncConfigStatus).toHaveBeenCalledTimes(2)
  })

  it('leitura ao vivo que confere a versão ANTERIOR não esconde a ressalva da base dos avisos', async () => {
    const published = doc({ tenants: ['9'] })
    // v4 publicada, push ainda a caminho, e um rascunho novo por cima; o
    // status ainda é o de antes (conferia a v3).
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...justProcessedView(published),
      draft: draftOf(doc({ tenants: ['9', '11'] }), 4),
      draftDiffersFromPublished: true,
    })
    vi.mocked(getSyncConfigStatus).mockResolvedValue({
      push: push('CONFIRMED'),
      remote: remote({ version: 3, matchesPublished: true }),
    })
    renderPage()

    await screen.findByRole('note', { name: 'Base dos avisos não confirmada' })
  })

  it('recusa 400 com o gav-tse adiante: a dica do reenvio diz reposicionar o contador antes', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({ push: push('REJECTED', { error: '400: SYNC_FILTER_INVALID: incoerente' }) }),
    )
    serveRemote({ version: 10, matchesPublished: false })
    renderPage()

    expect(
      await screen.findByText(/o contador de versões do Elo está atrás do dele: reposicione/),
    ).toBeInTheDocument()
    expect(processButton()).toBeEnabled()
  })

  it('recusa do documento com o gav-tse adiante: o painel mantém o conselho e o detalhe técnico', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        push: push('REJECTED', { error: '413: PAYLOAD_TOO_LARGE: request entity too large' }),
      }),
    )
    serveRemote({ version: 10, matchesPublished: false })
    renderPage()

    expect(await screen.findByText(/mais nova que a v3 publicada/)).toBeInTheDocument()
    expect(
      within(statusPanel()).getByText(/O gav-tse recusou a configuração\. Corrija \(ou estreite\)/),
    ).toBeInTheDocument()
    expect(within(statusPanel()).getByText('Detalhe técnico')).toBeInTheDocument()
  })

  it('mesma versão com outro conteúdo no gav-tse não vira "a v3, não a v3"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({ version: 3, matchesPublished: false })
    renderPage()

    expect(
      await screen.findByText(/O gav-tse informa a v3 com um conteúdo diferente do publicado/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/não a v3 publicada/)).not.toBeInTheDocument()
  })

  it('appliedAt fora do formato ISO aparece como veio, sem data inventada', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote({ appliedAt: '2024' })
    renderPage()

    await waitFor(() => expect(statusRow('Aplicada no gav-tse')).toBe('v3Valendo desde 2024'))
  })

  it('reenvio respondido sem versão nova diz o desfecho, sem anunciar sucesso', async () => {
    const unconfirmed = processedView({ push: resendablePush() })
    vi.mocked(getSyncConfig).mockResolvedValue(unconfirmed)
    vi.mocked(processSyncConfig).mockResolvedValue(unconfirmed)
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Nenhuma versão nova publicada',
        expect.stringMatching(/reenvio sem publicar uma versão nova/),
      ),
    )
    expect(processSyncConfig).toHaveBeenCalledTimes(1)
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('o seletor não oferece o que já está escolhido', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))

    expect(await screen.findByRole('option', { name: /CALDAS NOVAS/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /PORTO ALTO RESORT/ })).not.toBeInTheDocument()
    // Página fixa e folgada (o cache é por termo): os escolhidos são escondidos na exibição.
    expect(listSyncConfigOptions).toHaveBeenCalledWith(
      'tenants',
      expect.objectContaining({ limit: 50 }),
    )
  })

  it('item tirado da lista volta a ser oferecido no seletor na hora (sem esperar o cache)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))
    await screen.findByRole('option', { name: /CALDAS NOVAS/ })
    expect(screen.queryByRole('option', { name: /PORTO ALTO RESORT/ })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(within(tenants).getByRole('combobox'))

    expect(await screen.findByRole('option', { name: /PORTO ALTO RESORT/ })).toBeInTheDocument()
  })

  it('recusa do POST num reenvio não manda revisar rascunho', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView({ push: resendablePush() }))
    vi.mocked(processSyncConfig).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 422', status: 422 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao reenviar',
        expect.stringMatching(/recusou o reenvio da versão publicada/),
      ),
    )
  })

  it('422 no processamento diz que nada foi publicado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    vi.mocked(processSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 422', status: 422 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao processar',
        expect.stringMatching(/validação do gav-tse e nada foi publicado/),
      ),
    )
  })

  it('acrescenta pelo seletor por nome (o texto digitado no seletor é busca, não id)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))
    await user.type(within(tenants).getByRole('combobox'), 'caldas')
    await user.click(await screen.findByRole('option', { name: /CALDAS NOVAS/ }))

    expect(within(tenants).getByText('CALDAS NOVAS (11)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
  })

  it('restringir tipos de brinde de um parceiro exige ao menos um tipo antes de salvar', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      savedDraftView(doc({ tenants: ['7', '9'], partners: ['1026'] })),
    )
    const user = userEvent.setup()
    renderPage()

    const section = await screen.findByRole('region', { name: 'Tipos de brinde por parceiro' })
    await user.click(within(section).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /Restaurante Serra/ }))

    const group = within(section).getByRole('group', {
      name: 'Tipos de brinde de Restaurante Serra (1026)',
    })
    expect(group).toHaveTextContent(/Escolha ao menos um tipo/)
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled()

    await user.click(within(group).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /Jantar/ }))

    expect(within(group).getByText('Jantar (12)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled()
  })
  it('restrição de tipos de parceiro que fica fora da lista de Parceiros bloqueia o salvar', async () => {
    // Parceiros vazia (= todos) com restrição para 1026; acrescentar OUTRO
    // parceiro à lista deixa a chave 1026 órfã, que o gav-tse recusaria.
    vi.mocked(getSyncConfig).mockResolvedValue(
      savedDraftView(doc({ tenants: ['7', '9'], giftTypes: { '1026': ['12'] } })),
    )
    const user = userEvent.setup()
    renderPage()

    const partners = await screen.findByRole('region', { name: 'Parceiros' })
    await user.click(within(partners).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /Hotel Lago/ }))

    expect(screen.getByRole('alert', { name: 'Problemas na configuração' })).toHaveTextContent(
      /fora da lista de Parceiros/,
    )
    expect(
      screen.getByRole('group', { name: 'Tipos de brinde de Restaurante Serra (1026)' }),
    ).toHaveTextContent(/não está na lista de Parceiros/)
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled()
  })
})

describe('SyncConfig — acesso só de superadmin', () => {
  beforeEach(() => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    serveRemote()
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      items: [],
      total: 0,
      limit: 0,
      offset: 0,
      intact: true,
      hasMore: false,
      complete: true,
    })
  })

  afterEach(() => {
    // reset (e não clear): um `mockResolvedValueOnce` não consumido não vaza
    // para o teste seguinte.
    vi.resetAllMocks()
    // A edição não salva sobrevive em sessionStorage; um teste não herda a do outro.
    sessionStorage.clear()
  })

  it('quem não é Pagana não vê o menu e é redirecionado ao acessar a rota direto', async () => {
    renderWithProviders(<MainRoutes />, {
      // Com a flag da lista de vouchers, o redirecionamento cai numa tela
      // real (`/vouchers`); sem nenhuma flag cairia em `/no-access`.
      user: paganaUser({ pagana: false, permissions: ['canReadQrCodeAndCode'] }),
      initialEntries: ['/sync-config'],
    })

    expect(await screen.findByRole('heading', { name: 'Vouchers' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Sincronização com o TSE' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Sincronização com o TSE')).not.toBeInTheDocument()
    expect(getSyncConfig).not.toHaveBeenCalled()
    expect(getSyncConfigStatus).not.toHaveBeenCalled()
  })

  it('superadmin Pagana com `canManageGlobalSyncConfig` vê o menu e a tela', async () => {
    renderWithProviders(<MainRoutes />, {
      user: paganaUser({ permissions: ['canManageGlobalSyncConfig'] }),
      initialEntries: ['/sync-config'],
    })

    expect(
      await screen.findByRole('heading', { name: 'Sincronização com o TSE' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recorte global' })).toBeInTheDocument()
    expect(screen.getAllByText('Sincronização com o TSE').length).toBeGreaterThan(1)
  })

  it('superadmin Pagana SEM a flag não vê o menu nem a tela (a API responderia 403)', async () => {
    renderWithProviders(<MainRoutes />, {
      user: paganaUser({ permissions: ['canReadQrCodeAndCode'] }),
      initialEntries: ['/sync-config'],
    })

    expect(await screen.findByRole('heading', { name: 'Vouchers' })).toBeInTheDocument()
    expect(screen.queryByText('Sincronização com o TSE')).not.toBeInTheDocument()
    expect(getSyncConfig).not.toHaveBeenCalled()
  })
})
