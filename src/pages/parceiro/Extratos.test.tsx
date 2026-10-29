import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Extratos } from './Extratos'
import { listStatements } from '../../features/statements/api/statements-api'
import {
  STATEMENT_STATUSES,
  STATEMENT_STATUS_LABELS,
} from '../../features/statements/types/statement.types'
import { ApiError } from '../../lib/api/api-error'

const perm = vi.hoisted(() => ({ monthly: false }))
vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({
    can: (p: string) => p === 'canViewMonthlyHistory' && perm.monthly,
    isPermissionsCatalogLoading: false,
  }),
}))
vi.mock('../../features/statements/api/statements-api', () => ({ listStatements: vi.fn() }))

const item = (n: number, status: string, period = '2026-10') => ({
  id: `s${n}`,
  period,
  status,
  consumedCount: n,
  exceptionsApprovedCount: 0,
  totalDueCents: n * 1000,
  statusChangedAt: '2026-10-28T10:00:00.000Z',
})

function renderPage(initial = '/parceiro/extratos') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initial]}>
        <Extratos />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const page = (items: unknown[], totals?: object) =>
  ({ items, total: items.length, limit: 10, offset: 0, totals }) as never

describe('Extratos', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    vi.mocked(listStatements).mockReset()
    perm.monthly = false
  })

  it('consulta o servidor com paginação, ordem padrão e withTotals — sem ordenar nem filtrar no cliente', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([item(1, 'PAID')]))
    renderPage()
    await screen.findByText('outubro de 2026')
    expect(vi.mocked(listStatements).mock.calls[0][0]).toMatchObject({
      limit: 10,
      offset: 0,
      sort: '-period',
      withTotals: true,
    })
  })

  it('mostra os 8 estados com rótulos distintos', async () => {
    vi.mocked(listStatements).mockResolvedValue(
      page(
        STATEMENT_STATUSES.map((s, i) => item(i + 1, s, `2026-${String(i + 1).padStart(2, '0')}`)),
      ),
    )
    renderPage()
    await screen.findByText('janeiro de 2026')
    const table = screen.getByRole('table')
    for (const status of STATEMENT_STATUSES) {
      expect(within(table).getAllByText(STATEMENT_STATUS_LABELS[status]).length).toBeGreaterThan(0)
    }
    expect(new Set(STATEMENT_STATUSES.map((s) => STATEMENT_STATUS_LABELS[s])).size).toBe(8)
  })

  it('o estado da URL restaura filtros e vai na query (link compartilhável)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([item(1, 'APPROVED')]))
    renderPage(
      '/parceiro/extratos?status=APPROVED&periodFrom=2026-01&periodTo=2026-07&page=2&sort=-statusChangedAt',
    )
    await screen.findByText('outubro de 2026')
    expect(vi.mocked(listStatements).mock.calls[0][0]).toMatchObject({
      status: 'APPROVED',
      periodFrom: '2026-01',
      periodTo: '2026-07',
      sort: '-statusChangedAt',
      offset: 10,
    })
  })

  it('Total acumulado: só com a permissão e com sumCents presente; ausente não vira zero', async () => {
    perm.monthly = true
    vi.mocked(listStatements).mockResolvedValue(
      page([item(1, 'PAID')], {
        consumedCount: 1,
        sumCents: 123456,
        issuedCount: 1,
        expiredCount: 0,
      }),
    )
    renderPage()
    expect(await screen.findByText(/Total acumulado R\$\s*1\.234,56/)).toBeInTheDocument()
  })

  it('sem a permissão o total não aparece mesmo que a API o envie', async () => {
    vi.mocked(listStatements).mockResolvedValue(
      page([item(1, 'PAID')], {
        consumedCount: 1,
        sumCents: 123456,
        issuedCount: 1,
        expiredCount: 0,
      }),
    )
    renderPage()
    await screen.findByText('outubro de 2026')
    expect(screen.queryByText(/Total acumulado/)).not.toBeInTheDocument()
  })

  it('com a permissão mas sem sumCents não mostra R$ 0,00', async () => {
    perm.monthly = true
    vi.mocked(listStatements).mockResolvedValue(
      page([item(1, 'PAID')], { consumedCount: 1, issuedCount: 1, expiredCount: 0 }),
    )
    renderPage()
    await screen.findByText('outubro de 2026')
    expect(screen.queryByText(/Total acumulado/)).not.toBeInTheDocument()
  })

  it('não mostra caixa de busca (a API de extratos não tem busca textual)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([item(1, 'PAID')]))
    renderPage()
    await screen.findByText('outubro de 2026')
    expect(screen.queryByPlaceholderText('Buscar')).not.toBeInTheDocument()
  })

  it('vazio', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    renderPage()
    expect(await screen.findByText('Nenhum extrato com esses filtros.')).toBeInTheDocument()
  })

  it('erro mostra "Tentar novamente" e refaz a consulta', async () => {
    vi.mocked(listStatements).mockRejectedValueOnce(
      new ApiError({
        status: 403,
        op: 'statement.list',
        userMessage: 'Você não tem acesso aos extratos desse estabelecimento.',
      }),
    )
    renderPage()
    const retry = await screen.findByRole('button', { name: /Tentar novamente/ })
    vi.mocked(listStatements).mockResolvedValue(page([item(1, 'PAID')]))
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText('outubro de 2026')).toBeInTheDocument())
  })
})
