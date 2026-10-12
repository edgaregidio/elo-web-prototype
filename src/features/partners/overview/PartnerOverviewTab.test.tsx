import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import { WorkContextProvider } from '../../context/WorkContextProvider'
import { PartnerOverviewTab } from './PartnerOverviewTab'
import { listStatements } from '../../statements/api/statements-api'
import { listVouchers } from '../../vouchers/api/vouchers-api'
import { getDashboardSummary } from '../../dashboard/api/get-dashboard-summary'
import { ApiError } from '../../../lib/api/api-error'
import { currentPeriod } from '../../context/current-period'
import type { User } from '../../auth/types/auth.types'
import type { StatementListItem } from '../../statements/types/statement.types'

vi.mock('../../statements/api/statements-api', () => ({ listStatements: vi.fn() }))
vi.mock('../../vouchers/api/vouchers-api', () => ({ listVouchers: vi.fn() }))
vi.mock('../../dashboard/api/get-dashboard-summary', () => ({ getDashboardSummary: vi.fn() }))

let monetary = true
vi.mock('../../auth/hooks/use-permissions-catalog', () => {
  // O hook devolve a lista crua de `GET /permissions`. Uma referência por
  // valor de `monetary`, estável entre renders como a do TanStack.
  const cache = new Map<boolean, unknown>()
  const catalogFor = (exposes: boolean) => {
    if (!cache.has(exposes)) {
      const definitions = [
        {
          name: 'canViewMonthlyHistory',
          scope: 'gav',
          channel: 'web',
          exposesMonetaryTotals: exposes,
          description: '',
        },
      ]
      cache.set(exposes, definitions)
    }
    return cache.get(exposes)
  }
  return {
    usePermissionsCatalog: () => ({
      data: catalogFor(monetary),
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }),
  }
})

const NOW = new Date('2026-09-30T12:00:00.000Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

function user(): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    permissions: ['canViewMonthlyHistory'],
    pagana: false,
    memberships: [{ company: { id: 'c1', name: 'Empresa 1' }, allUnits: true, units: [] }],
  }
}

function st(over: Partial<StatementListItem>): StatementListItem {
  return {
    id: 's',
    period: '2026-09',
    status: 'SUBMITTED',
    consumedCount: 1,
    exceptionsApprovedCount: 0,
    totalDueCents: 0,
    closedAt: daysAgo(1),
    statusChangedAt: daysAgo(1),
    ...over,
  }
}

function page(items: StatementListItem[]) {
  return { items, total: items.length, limit: 200, offset: 0 }
}

function render(route = '/parceiros/p1?periodo=2026-09') {
  return renderWithProviders(
    <WorkContextProvider>
      <PartnerOverviewTab partnerId="p1" now={NOW} />
    </WorkContextProvider>,
    { user: user(), initialEntries: [route] },
  )
}

const norm = (t: string) => t.replace(/\s/g, ' ')
const brl = (t: string) => norm(t)

function card(title: string): HTMLElement {
  return screen.getByRole('region', { name: title })
}

function setup(
  opts: {
    periodStatements?: StatementListItem[]
    // Aging e Pendências vêm da MESMA consulta (uma query só, PP-102 review):
    // esta é a fonte única pros dois.
    unpaid?: StatementListItem[]
    vouchers?: Awaited<ReturnType<typeof listVouchers>>
  } = {},
) {
  vi.mocked(listStatements).mockImplementation(async (params) => {
    if (Array.isArray(params?.status)) return page(opts.unpaid ?? [])
    return page(opts.periodStatements ?? [])
  })
  vi.mocked(listVouchers).mockResolvedValue(
    opts.vouchers ?? { items: [], total: 0, limit: 1, offset: 0 },
  )
  vi.mocked(getDashboardSummary).mockResolvedValue({
    range: { from: '2026-09', to: '2026-09' },
    establishments: [],
  })
}

describe('PartnerOverviewTab', () => {
  beforeEach(() => {
    monetary = true
  })
  afterEach(() => vi.clearAllMocks())

  it('Repasse do período soma os extratos do período e formata em BRL', async () => {
    setup({
      periodStatements: [
        st({ id: 'a', totalDueCents: 10000 }),
        st({ id: 'b', totalDueCents: 5050 }),
      ],
    })
    render()
    await waitFor(() =>
      expect(brl(card('Repasse do período').textContent ?? '')).toContain('R$ 150,50'),
    )
    expect(listStatements).toHaveBeenCalledWith(
      expect.objectContaining({ establishment: 'p1', period: '2026-09' }),
    )
  })

  it('Consumidos mostra quantidade e R$ quando totals vem', async () => {
    setup({
      vouchers: {
        items: [],
        total: 12,
        limit: 1,
        offset: 0,
        totals: { count: 12, sumCents: 240000, quantitativeCount: 3 },
      },
    })
    render()
    const c = card('Consumidos')
    await waitFor(() => expect(c).toHaveTextContent('12'))
    await waitFor(() => expect(norm(c.textContent ?? '')).toContain('R$ 2.400,00'))
    expect(listVouchers).toHaveBeenCalledWith(
      expect.objectContaining({
        establishment: 'p1',
        period: '2026-09',
        status: 'CONSUMED',
        limit: 1,
        // Sem `withTotals` a API não agrega e `totals` nunca chega (PP-58).
        withTotals: true,
      }),
    )
  })

  it('Consumidos sem totals mostra só a quantidade, sem R$', async () => {
    setup({ vouchers: { items: [], total: 12, limit: 1, offset: 0 } })
    render()
    const c = card('Consumidos')
    await waitFor(() => expect(c).toHaveTextContent('12'))
    expect(c.textContent).not.toContain('R$')
    expect(c).not.toHaveTextContent(/referência quantitativa/i)
  })

  it('referência quantitativa aparece separada do R$', async () => {
    setup({
      vouchers: {
        items: [],
        total: 12,
        limit: 1,
        offset: 0,
        totals: { count: 12, sumCents: 1000, quantitativeCount: 4 },
      },
    })
    render()
    const c = card('Consumidos')
    expect(await within(c).findByText(/referência quantitativa: 4/i)).toBeInTheDocument()
    expect(norm(c.textContent ?? '')).toContain('R$ 10,00')
  })

  it('totals sem sumCents (a API o omite sem agregado monetário): sem R$, nunca "R$ 0,00"', async () => {
    setup({
      vouchers: {
        items: [],
        total: 7,
        limit: 1,
        offset: 0,
        totals: { count: 7, quantitativeCount: 2 },
      },
    })
    render()
    const c = card('Consumidos')
    expect(await within(c).findByText(/referência quantitativa: 2/i)).toBeInTheDocument()
    expect(c.textContent).not.toContain('R$')
  })

  it('sem canViewMonetaryTotals nenhum R$ aparece', async () => {
    monetary = false
    setup({
      periodStatements: [st({ totalDueCents: 10000 })],
      unpaid: [st({ totalDueCents: 7000 })],
      vouchers: {
        items: [],
        total: 5,
        limit: 1,
        offset: 0,
        totals: { count: 5, sumCents: 999, quantitativeCount: 1 },
      },
    })
    const { container } = render()
    await waitFor(() => expect(card('Consumidos')).toHaveTextContent('5'))
    await waitFor(() => expect(getDashboardSummary).toHaveBeenCalled())
    expect(container.textContent).not.toContain('R$')
  })

  it('Pendentes de pagamento soma só SUBMITTED, IN_REVIEW e APPROVED', async () => {
    setup({
      periodStatements: [
        st({ id: '1', status: 'SUBMITTED', totalDueCents: 1000 }),
        st({ id: '2', status: 'IN_REVIEW', totalDueCents: 2000 }),
        st({ id: '3', status: 'APPROVED', totalDueCents: 4000 }),
        st({ id: '4', status: 'PAID', totalDueCents: 8000 }),
        st({ id: '5', status: 'REJECTED', totalDueCents: 16000 }),
      ],
    })
    render()
    await waitFor(() =>
      expect(norm(card('Pendentes de pagamento').textContent ?? '')).toContain('R$ 70,00'),
    )
  })

  it('Aging distribui os não pagos por faixa', async () => {
    setup({
      unpaid: [
        st({ id: '1', status: 'APPROVED', totalDueCents: 1000, closedAt: daysAgo(10) }),
        st({ id: '2', status: 'APPROVED', totalDueCents: 2000, closedAt: daysAgo(45) }),
        st({ id: '3', status: 'CLOSED', totalDueCents: 4000, closedAt: daysAgo(90) }),
        st({ id: '4', status: 'CLOSED', totalDueCents: 8000, closedAt: daysAgo(100) }),
      ],
    })
    render()
    const c = card('Aging')
    await waitFor(() => expect(norm(c.textContent ?? '')).toContain('R$ 120,00'))
    const t = norm(c.textContent ?? '')
    expect(t).toContain('R$ 10,00')
    expect(t).toContain('R$ 20,00')
    expect(within(c).getByText('0–30 dias').parentElement).toHaveTextContent('1')
    expect(within(c).getByText('Mais de 60 dias').parentElement).toHaveTextContent('2')
  })

  it('Pendências respeita N (7 fora, 8 dentro), mostra motivo e linka o Financeiro', async () => {
    setup({
      unpaid: [
        st({ id: 'x7', status: 'PENDING_ATTACHMENT', period: '2026-01', closedAt: daysAgo(7) }),
        st({ id: 'x8', status: 'PENDING_ATTACHMENT', period: '2026-02', closedAt: daysAgo(8) }),
        st({
          id: 'r',
          status: 'REJECTED',
          period: '2026-03',
          rejectionReason: 'NF ilegível',
          statusChangedAt: daysAgo(2),
        }),
        st({ id: 'ir', status: 'IN_REVIEW', period: '2026-04', statusChangedAt: daysAgo(12) }),
        st({ id: 'pd', status: 'PAID', period: '2026-05', closedAt: daysAgo(40) }),
      ],
    })
    render('/parceiros/p1?empresa=c1&periodo=2026-09')
    const c = card('Pendências')
    expect(await within(c).findByText(/NF pendente há 8 dias/)).toBeInTheDocument()
    expect(within(c).queryByText(/NF pendente há 7 dias/)).not.toBeInTheDocument()
    expect(within(c).getByText(/Rejeitado: NF ilegível/)).toBeInTheDocument()
    expect(within(c).getByText(/Em análise há 12 dias/)).toBeInTheDocument()
    const links = within(c).getAllByRole('link')
    expect(links).toHaveLength(3)
    // Ordenados por dias (desc): IN_REVIEW (12), PENDING_ATTACHMENT (8), REJECTED (2).
    // Cada link leva o `ano`/`status` do PRÓPRIO extrato da pendência — não um
    // `?periodo=` fantasma que a aba Financeiro ignora (filtra só ano/status).
    const expected = [
      { ano: '2026', status: 'IN_REVIEW' },
      { ano: '2026', status: 'PENDING_ATTACHMENT' },
      { ano: '2026', status: 'REJECTED' },
    ]
    links.forEach((link, i) => {
      const href = link.getAttribute('href') ?? ''
      expect(href).toContain('/parceiros/p1/financeiro')
      expect(href).toContain('empresa=c1')
      expect(href).toContain(`ano=${expected[i].ano}`)
      expect(href).toContain(`status=${expected[i].status}`)
    })
    expect(listStatements).toHaveBeenCalledWith(
      expect.objectContaining({
        establishment: 'p1',
        // Aging e Pendências compartilham a mesma consulta (uma query só):
        // o status cobre o superconjunto "não pago", de onde as pendências
        // (PENDING_ATTACHMENT/REJECTED/IN_REVIEW) são um subconjunto.
        status: ['CLOSED', 'PENDING_ATTACHMENT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED'],
        limit: 200,
      }),
    )
  })

  it('o link da pendência leva o ano/status do próprio extrato, não o período do contexto', async () => {
    setup({ unpaid: [st({ id: 'r', status: 'REJECTED', rejectionReason: 'x' })] })
    render('/parceiros/p1')
    const link = await within(card('Pendências')).findByRole('link')
    // A empresa única do usuário é a do contexto; `st()` default period é
    // 2026-09 (sem override) — o filtro vem de lá, não de `?periodo=`.
    expect(link.getAttribute('href')).toBe(
      '/parceiros/p1/financeiro?ano=2026&status=REJECTED&empresa=c1',
    )
  })

  it('?periodo= muda o período das APIs; sem ele usa o mês corrente', async () => {
    setup()
    const { unmount } = render('/parceiros/p1?periodo=2026-03')
    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-03' })),
    )
    expect(listStatements).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-03' }))
    expect(getDashboardSummary).toHaveBeenCalledWith({ from: '2026-03', to: '2026-03' })
    unmount()
    vi.clearAllMocks()
    setup()
    render('/parceiros/p1')
    const cur = currentPeriod()
    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ period: cur })),
    )
  })

  it('403 em listVouchers esconde só o card Consumidos', async () => {
    setup({ periodStatements: [st({ totalDueCents: 100 })] })
    vi.mocked(listVouchers).mockRejectedValue(new ApiError({ message: 'x', status: 403 }))
    render()
    expect(
      await within(card('Consumidos')).findByText('Sem permissão para ver este bloco.'),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(norm(card('Repasse do período').textContent ?? '')).toContain('R$ 1,00'),
    )
    expect(screen.getAllByText('Sem permissão para ver este bloco.')).toHaveLength(1)
  })

  it('erro genérico mostra mensagem e Tentar novamente no bloco', async () => {
    setup()
    vi.mocked(listVouchers).mockRejectedValueOnce(new Error('boom'))
    render()
    const c = card('Consumidos')
    expect(await within(c).findByText(/Não foi possível carregar/)).toBeInTheDocument()
    vi.mocked(listVouchers).mockResolvedValue({ items: [], total: 9, limit: 1, offset: 0 })
    await userEvent.click(within(c).getByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(c).toHaveTextContent('9'))
  })

  it('Uso/exceções usa o estabelecimento certo do summary e "—" quando ausente', async () => {
    setup()
    vi.mocked(getDashboardSummary).mockResolvedValue({
      range: { from: '2026-09', to: '2026-09' },
      establishments: [
        {
          establishment: { id: 'p2', name: 'Outro' },
          active: true,
          issuedCount: 1,
          consumedCount: 1,
          expiredCount: 0,
          usageRate: 0.99,
          exceptionRate: 0.88,
          lastConsumptionAt: null,
          statements: [],
        },
        {
          establishment: { id: 'p1', name: 'Este' },
          active: true,
          issuedCount: 10,
          consumedCount: 6,
          expiredCount: 0,
          usageRate: 0.6,
          exceptionRate: 0.05,
          lastConsumptionAt: null,
          statements: [],
        },
      ],
    })
    const { unmount } = render()
    const c = card('Uso / exceções')
    await waitFor(() => expect(c).toHaveTextContent('60'))
    expect(c).toHaveTextContent('5')
    expect(c).not.toHaveTextContent('99')
    unmount()
    vi.mocked(getDashboardSummary).mockResolvedValue({
      range: { from: '2026-09', to: '2026-09' },
      establishments: [],
    })
    render()
    await waitFor(() => expect(card('Uso / exceções').textContent).toContain('—'))
    expect(card('Uso / exceções').textContent).not.toMatch(/\d/)
  })

  it('Uso/exceções: resposta sem `establishments` (ou `null`) mostra "—", sem erro', async () => {
    // Enquanto carrega o bloco já mostra "—"; espera a consulta assentar
    // antes de conferir que ela não virou erro.
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    for (const body of [{ range: { from: '2026-09', to: '2026-09' } }, null]) {
      setup()
      vi.mocked(getDashboardSummary).mockResolvedValue(body as never)
      const { unmount } = render()
      await waitFor(() => expect(getDashboardSummary).toHaveBeenCalled())
      await settle()
      const c = card('Uso / exceções')
      expect(within(c).queryByRole('alert')).toBeNull()
      expect(c.textContent).toContain('—')
      unmount()
      vi.mocked(getDashboardSummary).mockClear()
    }
  })
})
