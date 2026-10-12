import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { SyncConfig } from './SyncConfig'
import { apiRequest } from '../lib/api/api-client'

// Diferente de SyncConfig.test.tsx: aqui só o `apiRequest` é falso. A
// conferência das respostas (sync-config-api) roda de verdade dentro da
// tela — é ela que decide entre mostrar o estado e "formato não reconhecido".
// As respostas abaixo têm a forma REAL dos DTOs do voucher-api (PP-234,
// `apps/voucher-api/src/sync-config/dto/`).
vi.mock('../lib/api/api-client', () => ({ apiRequest: vi.fn() }))
vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const HUGO = '7b0c1f3e-8f62-4c1e-9d2a-0f3f0e9f4a11'
const FILTER = { tenants: ['7'], units: [], partners: [], giftTypes: {} }

const DRAFT = { ...FILTER, revision: 4, updatedBy: HUGO, updatedAt: '2026-10-01T11:59:00.000Z' }

const PUBLISHED = {
  version: 3,
  filter: FILTER,
  publishedBy: HUGO,
  publishedAt: '2026-10-01T12:00:00.000Z',
  draftRevision: 4,
}

function push(status: string, partial: Record<string, unknown> = {}) {
  return {
    status,
    version: 3,
    requestedAt: '2026-10-01T12:00:01.000Z',
    acceptedAt: null,
    error: null,
    backfillJobs: [],
    ...partial,
  }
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

function serve(view: unknown, remote: unknown = REMOTE) {
  vi.mocked(apiRequest).mockImplementation(async (path: string) => {
    if (path === '/sync-config') return view
    if (path === '/sync-config/process') return view
    if (path === '/sync-config/status') {
      return { push: (view as { push: unknown }).push, remote }
    }
    if (path === `/users/${HUGO}`) return { id: HUGO, name: 'Hugo', login: 'hugo' }
    // A busca de nome é POR id (`search`): a resposta traz o `tseId`.
    if (path.startsWith('/sync-config/options/tenants?search=7')) {
      return {
        items: [{ tseId: '7', name: 'PORTO ALTO RESORT', acronym: 'PAR', orphaned: false }],
        total: 1,
        limit: 200,
        offset: 0,
      }
    }
    return { items: [], total: 0, limit: 200, offset: 0 }
  })
}

describe('SyncConfig — respostas reais passando pela conferência', () => {
  afterEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
  })

  it('push recusado pelo gav-tse (REJECTED) aparece como recusa', async () => {
    serve(
      {
        draft: DRAFT,
        published: PUBLISHED,
        draftDiffersFromPublished: false,
        push: push('REJECTED', {
          error: '400: partner 1026 has a gift type list but is not in `partners`',
        }),
      },
      { ...REMOTE, version: 2, matchesPublished: false },
    )
    renderWithProviders(<SyncConfig />, {
      user: paganaUser({ permissions: ['canManageGlobalSyncConfig'] }),
    })

    expect(await screen.findByText(/O gav-tse recusou a configuração/)).toBeInTheDocument()
    expect(screen.queryByText(/formato que esta tela não reconhece/)).not.toBeInTheDocument()
  })

  it('aceito mas não confirmado por versão de FORA (UNCONFIRMED) pode ser reenviado com `resync`', async () => {
    serve({
      draft: DRAFT,
      published: PUBLISHED,
      draftDiffersFromPublished: false,
      push: push('UNCONFIRMED', {
        acceptedAt: '2026-10-01T12:00:02.000Z',
        error:
          'superseded_by_unknown: VERSÃO DE FORA — versão 12 em vigor lá, maior que qualquer versão publicada pelo Elo (a última é 3)',
      }),
    })
    const user = userEvent.setup()
    renderWithProviders(<SyncConfig />, {
      user: paganaUser({ permissions: ['canManageGlobalSyncConfig'] }),
    })

    expect(await screen.findByText(/a conferência não confirmou/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Processar configuração' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith('/sync-config/process', {
        op: 'syncConfig.process',
        method: 'POST',
        body: { draftRevision: 4, resync: true },
      }),
    )
  })

  it('processado e confirmado: nomes pela rota de opções, versão em vigor pelo /status, autor pelo nome', async () => {
    serve({
      draft: DRAFT,
      published: PUBLISHED,
      draftDiffersFromPublished: false,
      push: push('CONFIRMED', { acceptedAt: '2026-10-01T12:00:04.000Z' }),
    })
    renderWithProviders(<SyncConfig />, {
      user: paganaUser({ permissions: ['canManageGlobalSyncConfig'] }),
    })

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    expect(await within(tenants).findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: 'Status do processamento' })
    expect(within(panel).getByText('Sucesso')).toBeInTheDocument()
    expect(await within(panel).findByText(/Valendo desde/)).toBeInTheDocument()
    expect(await within(panel).findByText(/· Hugo/)).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Estado da configuração' })).toHaveTextContent(
      'Processado — versão 3 publicada e aceita pelo gav-tse',
    )
    expect(apiRequest).toHaveBeenCalledWith('/sync-config/status', { op: 'syncConfig.status' })
  })

  it('a forma ASSUMIDA antes do PP-234 é recusada como formato desconhecido', async () => {
    serve({
      draft: null,
      published: { version: 3, document: FILTER, publishedAt: '2026-10-01T12:00:00Z' },
      lastPush: null,
      appliedVersion: 3,
    })
    renderWithProviders(<SyncConfig />, {
      user: paganaUser({ permissions: ['canManageGlobalSyncConfig'] }),
    })

    expect(await screen.findByText(/formato que esta tela não reconhece/)).toBeInTheDocument()
    expect(screen.queryByText(/Sem restrição/)).not.toBeInTheDocument()
  })
})
