import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { SyncConfig } from './SyncConfig'
import { apiRequest } from '../lib/api/api-client'

// Diferente de SyncConfig.test.tsx: aqui só o `apiRequest` é falso. A
// conferência das respostas (sync-config-api) roda de verdade dentro da
// tela — é ela que decide entre mostrar o estado e "formato não reconhecido".
vi.mock('../lib/api/api-client', () => ({ apiRequest: vi.fn() }))
vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const DOCUMENT = { tenants: ['7'], units: [], partners: [], giftTypes: {} }

function serve(view: unknown) {
  vi.mocked(apiRequest).mockImplementation(async (path: string) => {
    if (path === '/sync-config') return view
    if (path.startsWith('/sync-config/options/tenants')) {
      return { items: [{ id: '7', name: 'PORTO ALTO RESORT' }], total: 1, limit: 1, offset: 0 }
    }
    return { items: [], total: 0, limit: 0, offset: 0 }
  })
}

const PUBLISHED = {
  version: 3,
  document: DOCUMENT,
  publishedAt: '2026-10-01T12:00:00Z',
  publishedBy: { id: 'u1', name: 'Hugo' },
}

describe('SyncConfig — respostas reais passando pela conferência', () => {
  afterEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
  })

  it('push recusado pelo gav-tse (erro em texto livre) aparece como recusa', async () => {
    serve({
      draft: null,
      published: PUBLISHED,
      lastPush: {
        version: 3,
        requestedAt: '2026-10-01T12:00:00Z',
        acceptedAt: null,
        error: 'partner 1026 has a gift type list but is not in `partners`',
      },
      appliedVersion: 2,
    })
    renderWithProviders(<SyncConfig />, { user: paganaUser() })

    expect(await screen.findByText(/O gav-tse recusou a configuração/)).toBeInTheDocument()
    expect(screen.queryByText(/formato que esta tela não reconhece/)).not.toBeInTheDocument()
  })

  it('aceito mas não conferido (UNCONFIRMED:) aparece e pode ser repetido', async () => {
    serve({
      draft: null,
      published: PUBLISHED,
      lastPush: {
        version: 3,
        requestedAt: new Date().toISOString(),
        acceptedAt: new Date().toISOString(),
        error: 'UNCONFIRMED:get-failed',
      },
      appliedVersion: 2,
    })
    renderWithProviders(<SyncConfig />, { user: paganaUser() })

    expect(await screen.findByText(/a conferência não confirmou/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Processar configuração' })).toBeEnabled()
  })

  it('processado e aceito: nomes resolvidos pela rota de opções', async () => {
    serve({
      draft: null,
      published: PUBLISHED,
      lastPush: {
        version: 3,
        requestedAt: '2026-10-01T12:00:00Z',
        acceptedAt: '2026-10-01T12:00:04Z',
        error: null,
      },
      appliedVersion: 3,
    })
    renderWithProviders(<SyncConfig />, { user: paganaUser() })

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    expect(await within(tenants).findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
  })
})
