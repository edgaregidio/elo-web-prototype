import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Home } from './Home'
import { getDashboardSummary } from '../features/dashboard/api/get-dashboard-summary'
import { listStatements } from '../features/statements/api/statements-api'
import { listVouchers } from '../features/vouchers/api/vouchers-api'
import { getAging, getDashboardSeries } from '../features/reports/api/reports-api'
import type { EstablishmentDashboardSummary } from '../features/dashboard/types/dashboard-summary.types'
import type { User } from '../features/auth/types/auth.types'
import type { Voucher } from '../features/vouchers/types/voucher.types'

// Mesmo padrão de mock de `usePermission` da SidebarLeft.test.tsx (Task 1):
// controla `can` por uma lista de flags mutável entre testes.
let currentFlags: string[] = []
let currentUser: User | null = null
let currentCanViewMonetaryTotals = false

vi.mock('../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({
    user: currentUser,
    isPagana: Boolean(currentUser?.pagana),
    isCentral: Boolean(currentUser) && !currentUser?.establishmentId,
    hasPermission: (flag: string) => currentFlags.includes(flag),
    hasAnyPermission: (flags: string[]) => flags.some((f) => currentFlags.includes(f)),
    hasAllPermissions: (flags: string[]) => flags.every((f) => currentFlags.includes(f)),
    hasCapability: () => false,
    canViewMonetaryTotals: currentCanViewMonetaryTotals,
    can: (requirement: unknown) => {
      const flags = currentFlags
      if (typeof requirement === 'string') return flags.includes(requirement)
      if (requirement && typeof requirement === 'object' && 'any' in requirement) {
        return (requirement as { any: string[] }).any.some((f) => flags.includes(f))
      }
      if (requirement && typeof requirement === 'object' && 'all' in requirement) {
        return (requirement as { all: string[] }).all.every((f) => flags.includes(f))
      }
      return false
    },
    isPermissionsCatalogLoading: false,
    hasPermissionsCatalogError: false,
    retryPermissionsCatalog: () => {},
  }),
}))

// O contexto de trabalho controlado pelo teste (empresa, salas, período):
// mockar o hook evita montar o `WorkContextProvider` inteiro.
const ctx = vi.hoisted(() => ({
  mode: 'choice' as string,
  companyId: null as string | null,
  unitIds: [] as string[],
  period: '2026-09' as string | null,
}))
vi.mock('../features/context/use-work-context', () => ({
  useWorkContext: () => ({
    ...ctx,
    companies: [],
    companyExplicit: false,
    setCompanyId: vi.fn(),
    units: [],
    unitsLoading: false,
    setUnitIds: vi.fn(),
    setPeriod: vi.fn(),
    supports: { company: true, unit: true, period: true },
  }),
}))

vi.mock('../features/reports/api/reports-api', () => ({
  getDashboardSeries: vi.fn(() => Promise.resolve([])),
  getAging: vi.fn(() => Promise.resolve({ rows: [], totals: { count: 0 } })),
}))

vi.mock('../features/dashboard/api/get-dashboard-summary', () => ({
  getDashboardSummary: vi.fn(() =>
    Promise.resolve({ range: { from: '2026-09', to: '2026-09' }, establishments: [] }),
  ),
}))

vi.mock('../features/statements/api/statements-api', () => ({
  listStatements: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 1, offset: 0 })),
}))

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  listVouchers: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 10, offset: 0 })),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// O modal em si já tem cobertura própria (IssueVoucherModal.test.tsx); aqui
// só precisamos confirmar que o bloco Operacional o abre.
vi.mock('../features/vouchers/components/IssueVoucherModal', () => ({
  IssueVoucherModal: () => <div role="dialog">Modal de emissão</div>,
}))

function centralUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    pagana: false,
    ...overrides,
  }
}

function voucher(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: 'v1',
    code: 'ABC123',
    status: 'AVAILABLE',
    valueSnapshotCents: 10000,
    issuedAt: '2026-09-01T00:00:00.000Z',
    expiresAt: '2026-10-01T00:00:00.000Z',
    beneficiaryName: 'Maria',
    ...overrides,
  }
}

function renderHome() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function establishment(
  overrides: Partial<EstablishmentDashboardSummary> = {},
): EstablishmentDashboardSummary {
  return {
    establishment: { id: 'e1', name: 'Estabelecimento 1' },
    active: true,
    issuedCount: 5,
    consumedCount: 2,
    expiredCount: 1,
    quantitativeConsumedCount: 0,
    quantitativeIssuedCount: 0,
    usageRate: 40,
    exceptionRate: 0,
    lastConsumptionAt: null,
    statements: [{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }],
    ...overrides,
  }
}

function sectionOf(name: string): Promise<HTMLElement> {
  return screen
    .findByRole('heading', { name })
    .then((heading) => heading.closest('section') as HTMLElement)
}

beforeEach(() => {
  Object.assign(ctx, { mode: 'choice', companyId: null, unitIds: [], period: '2026-09' })
  vi.mocked(getDashboardSeries).mockResolvedValue([])
  vi.mocked(getAging).mockResolvedValue({ rows: [], totals: { count: 0 } })
  currentFlags = []
  currentUser = centralUser()
  currentCanViewMonetaryTotals = false
  // Cada teste parte do mesmo padrão "vazio, sem erro" — os testes que
  // precisam de outra resposta a sobrescrevem localmente. `mockResolvedValue`
  // troca a implementação inteira, então um `mockImplementation` deixado por
  // um teste anterior nunca vaza para o próximo.
  vi.mocked(getDashboardSummary).mockResolvedValue({
    range: { from: '2026-09', to: '2026-09' },
    establishments: [],
  })
  vi.mocked(listStatements).mockResolvedValue({ items: [], total: 0, limit: 1, offset: 0 })
  vi.mocked(listVouchers).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('Home — Início por perfil (PP-98)', () => {
  it('canManageUsers: mostra só o bloco Administrativo', async () => {
    currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
    renderHome()

    expect(await screen.findByRole('heading', { name: 'Administrativo' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Financeiro' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Operacional' })).not.toBeInTheDocument()
    await waitFor(() => expect(getDashboardSummary).toHaveBeenCalled())
  })

  it('canReviewStatements sem canIssueVouchers: mostra só o bloco Financeiro', async () => {
    currentFlags = ['canReviewStatements']
    renderHome()

    expect(await screen.findByRole('heading', { name: 'Financeiro' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Administrativo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Operacional' })).not.toBeInTheDocument()
    await waitFor(() => expect(listStatements).toHaveBeenCalled())
  })

  it('canIssueVouchers: mostra só o bloco Operacional (Financeiro some, mesmo com canReviewStatements)', async () => {
    currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode', 'canReviewStatements']
    renderHome()

    expect(await screen.findByRole('heading', { name: 'Operacional' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Financeiro' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Administrativo' })).not.toBeInTheDocument()
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
  })

  it('Admin + Operacional: mostra os dois blocos, na ordem Administrativo → Operacional', async () => {
    currentFlags = [
      'canManageUsers',
      'canViewMonthlyHistory',
      'canIssueVouchers',
      'canReadQrCodeAndCode',
    ]
    renderHome()

    const admin = await screen.findByRole('heading', { name: 'Administrativo' })
    const operations = await screen.findByRole('heading', { name: 'Operacional' })
    expect(admin).toBeInTheDocument()
    expect(operations).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Financeiro' })).not.toBeInTheDocument()

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings.indexOf('Administrativo')).toBeLessThan(headings.indexOf('Operacional'))
  })

  it('sem nenhum perfil aplicável, mostra os atalhos do menu (placeholder)', () => {
    currentFlags = []
    renderHome()

    expect(screen.getByRole('navigation', { name: 'Atalhos' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Administrativo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Financeiro' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Operacional' })).not.toBeInTheDocument()
  })

  it('erro em um bloco não derruba os outros', async () => {
    currentFlags = [
      'canManageUsers',
      'canViewMonthlyHistory',
      'canIssueVouchers',
      'canReadQrCodeAndCode',
    ]
    vi.mocked(getDashboardSummary).mockRejectedValueOnce(new Error('falhou'))
    vi.mocked(listVouchers).mockResolvedValueOnce({
      items: [voucher()],
      total: 1,
      limit: 10,
      offset: 0,
    })
    renderHome()

    // Bloco Administrativo mostra o erro com "Tentar de novo"...
    // (o resumo e os faturamentos recentes leem o mesmo summary: dois alertas)
    expect(await screen.findByText(/não foi possível carregar o resumo/i)).toBeInTheDocument()
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: /tentar de novo/i }).length).toBeGreaterThan(0)

    // ...enquanto o Operacional segue mostrando seus dados normalmente.
    expect(await screen.findByText('ABC123')).toBeInTheDocument()
  })

  it('sem canViewMonetaryTotals, o resumo do Administrativo não mostra "R$"', async () => {
    currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
    currentCanViewMonetaryTotals = false
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      range: { from: '2026-09', to: '2026-09' },
      establishments: [
        {
          establishment: { id: 'e1', name: 'Estabelecimento 1' },
          active: true,
          issuedCount: 5,
          consumedCount: 2,
          expiredCount: 1,
          usageRate: 40,
          exceptionRate: 0,
          lastConsumptionAt: null,
          statements: [{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }],
        },
      ],
    })
    renderHome()

    const admin = await screen.findByRole('heading', { name: 'Administrativo' })
    const section = admin.closest('section') as HTMLElement
    await waitFor(() => expect(within(section).getByText('5')).toBeInTheDocument())
    expect(within(section).queryByText(/R\$/)).not.toBeInTheDocument()
  })

  it('com canViewMonetaryTotals e extrato detalhado, o resumo mostra o repasse em "R$"', async () => {
    // PP-773/PP-829: a central só recebe o valor com `canViewDetailedStatement`.
    currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
    currentCanViewMonetaryTotals = true
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      range: { from: '2026-09', to: '2026-09' },
      establishments: [
        {
          establishment: { id: 'e1', name: 'Estabelecimento 1' },
          active: true,
          issuedCount: 5,
          consumedCount: 2,
          expiredCount: 1,
          usageRate: 40,
          exceptionRate: 0,
          lastConsumptionAt: null,
          statements: [{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }],
        },
      ],
    })
    renderHome()

    const admin = await screen.findByRole('heading', { name: 'Administrativo' })
    const section = admin.closest('section') as HTMLElement
    await waitFor(() => expect(within(section).getByText(/R\$/)).toBeInTheDocument())
  })

  // Conta de parceiro também carrega canIssueVouchers (D11), mas não emite
  // pela web: sem botão e sem lista, o Operacional seria só o título — e
  // ainda esconderia os atalhos e o Financeiro.
  describe('conta de parceiro (estabelecimento) com canIssueVouchers', () => {
    it('sem outro bloco: nada de Operacional vazio, os atalhos do menu aparecem', () => {
      currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode']
      currentUser = centralUser({ establishmentId: 'est-1', permissions: currentFlags })
      renderHome()

      expect(screen.queryByRole('heading', { name: 'Operacional' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /emitir voucher/i })).not.toBeInTheDocument()
      expect(screen.getByRole('navigation', { name: 'Atalhos' })).toBeInTheDocument()
    })

    it('com canReviewStatements: o Financeiro aparece', async () => {
      currentFlags = ['canIssueVouchers', 'canReviewStatements']
      currentUser = centralUser({ establishmentId: 'est-1', permissions: currentFlags })
      renderHome()

      expect(await screen.findByRole('heading', { name: 'Financeiro' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Operacional' })).not.toBeInTheDocument()
    })
  })

  it('Operacional: clicar em "Emitir voucher" abre o IssueVoucherModal', async () => {
    const user = userEvent.setup()
    currentFlags = ['canIssueVouchers']
    currentUser = centralUser({ establishmentId: null, permissions: ['canIssueVouchers'] })
    renderHome()

    const button = await screen.findByRole('button', { name: /emitir voucher/i })
    await user.click(button)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('Operacional: sem vouchers, mostra a mensagem de vazio', async () => {
    currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode']
    renderHome()

    expect(await screen.findByText('Nenhum voucher emitido ainda.')).toBeInTheDocument()
  })

  // "Últimos vouchers" mostra todos os status; sem `status=ALL` a listagem
  // abriria em Disponível e um voucher consumido visto aqui sumiria lá.
  it('Operacional: "Ver todos" abre Vouchers na aba Todos (status=ALL)', async () => {
    currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode']
    renderHome()

    expect(await screen.findByRole('link', { name: 'Ver todos' })).toHaveAttribute(
      'href',
      '/vouchers?status=ALL',
    )
  })

  // PP-427: "Últimos vouchers" importava uma cópia de VOUCHER_STATUS_BADGE
  // anterior ao PP-219, que trocava os rótulos de VALIDATED e CANCELLED.
  it('Operacional: "Últimos vouchers" mostra "Reservado" para VALIDATED, não "Consumido"', async () => {
    currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode']
    vi.mocked(listVouchers).mockResolvedValue({
      items: [voucher({ status: 'VALIDATED' })],
      total: 1,
      limit: 10,
      offset: 0,
    })
    renderHome()

    expect(await screen.findByText('Reservado')).toBeInTheDocument()
    expect(screen.queryByText('Consumido')).not.toBeInTheDocument()
  })

  it('Financeiro: a fila por status, com o rótulo da aba e link para /financeiro?status=', async () => {
    currentFlags = ['canReviewStatements']
    vi.mocked(listStatements).mockImplementation((params = {}) =>
      Promise.resolve({
        items: [],
        total: params.status === 'PAID' ? 3 : 0,
        limit: 1,
        offset: 0,
      }),
    )
    renderHome()

    const heading = await screen.findByRole('heading', { name: 'Financeiro' })
    const section = heading.closest('section') as HTMLElement
    await waitFor(() => expect(within(section).getByText('3')).toBeInTheDocument())
    expect(within(section).getByText('Pagas').closest('a')).toHaveAttribute(
      'href',
      '/financeiro?status=PAID',
    )
  })

  // Sem tudo-ou-nada: cada status aparece (ou falha) por conta própria.
  it('Financeiro: um status com falha mostra só o seu erro; os outros aparecem', async () => {
    const user = userEvent.setup()
    currentFlags = ['canReviewStatements']
    vi.mocked(listStatements).mockImplementation((params = {}) =>
      params.status === 'REJECTED'
        ? Promise.reject(new Error('falhou'))
        : Promise.resolve({
            items: [],
            total: params.status === 'PAID' ? 3 : 0,
            limit: 1,
            offset: 0,
          }),
    )
    renderHome()

    const heading = await screen.findByRole('heading', { name: 'Financeiro' })
    const section = heading.closest('section') as HTMLElement
    await waitFor(() => expect(within(section).getByText('3')).toBeInTheDocument())
    const alert = await within(section).findByRole('alert')
    expect(alert).toHaveTextContent('Falha ao carregar')
    expect(within(section).getAllByRole('alert')).toHaveLength(1)

    // "Tentar de novo" refaz só o status que falhou.
    vi.mocked(listStatements).mockClear()
    vi.mocked(listStatements).mockResolvedValue({ items: [], total: 5, limit: 1, offset: 0 })
    await user.click(within(section).getByRole('button', { name: 'Tentar de novo: Rejeitadas' }))
    await waitFor(() => expect(within(section).getAllByText('5').length).toBeGreaterThan(0))
    expect(listStatements).toHaveBeenCalledTimes(1)
    expect(listStatements).toHaveBeenCalledWith({ status: 'REJECTED', limit: 1 })
  })

  it('Financeiro: um status lento não segura os que já chegaram', async () => {
    currentFlags = ['canReviewStatements']
    vi.mocked(listStatements).mockImplementation((params = {}) =>
      params.status === 'REJECTED'
        ? new Promise(() => {})
        : Promise.resolve({
            items: [],
            total: params.status === 'PAID' ? 3 : 0,
            limit: 1,
            offset: 0,
          }),
    )
    renderHome()

    const heading = await screen.findByRole('heading', { name: 'Financeiro' })
    const section = heading.closest('section') as HTMLElement
    await waitFor(() => expect(within(section).getByText('3')).toBeInTheDocument())
    expect(
      within(section).getByRole('status', { name: 'Carregando Rejeitadas' }),
    ).toBeInTheDocument()
  })

  it('Financeiro: sem nenhum extrato mudado, a lista diz que não há nenhum', async () => {
    currentFlags = ['canReviewStatements']
    renderHome()

    expect(await screen.findByText('Nenhum extrato encontrado.')).toBeInTheDocument()
  })

  // I4 (PP-98 PR3): cada seção só aparece com a MESMA permissão que o backend
  // exige da chamada dela — GET /dashboard/summary pede canViewMonthlyHistory
  // e GET /vouchers pede canReadQrCodeAndCode. Com os bundles semeados isso
  // coincide, mas concessões por usuário (PP-48) separam as flags.
  describe('seções gated como as chamadas (I4)', () => {
    it('canManageUsers sem canViewMonthlyHistory: bloco e atalhos aparecem, resumo não (sem chamada)', async () => {
      currentFlags = ['canManageUsers']
      renderHome()

      const admin = await screen.findByRole('heading', { name: 'Administrativo' })
      const section = admin.closest('section') as HTMLElement
      expect(
        within(section).getByRole('navigation', { name: 'Atalhos administrativos' }),
      ).toBeInTheDocument()
      expect(within(section).queryByText(/^Resumo de/)).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(getDashboardSummary).not.toHaveBeenCalled()
    })

    it('canManageUsers com canViewMonthlyHistory: resumo aparece e é buscado', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      renderHome()

      const admin = await screen.findByRole('heading', { name: 'Administrativo' })
      const section = admin.closest('section') as HTMLElement
      expect(within(section).getByText(/^Resumo de/)).toBeInTheDocument()
      await waitFor(() => expect(getDashboardSummary).toHaveBeenCalled())
    })

    it('canIssueVouchers sem canReadQrCodeAndCode: "Emitir voucher" fica, "Últimos vouchers" some (sem chamada)', async () => {
      currentFlags = ['canIssueVouchers']
      currentUser = centralUser({ establishmentId: null, permissions: ['canIssueVouchers'] })
      renderHome()

      await screen.findByRole('heading', { name: 'Operacional' })
      expect(screen.getByRole('button', { name: /emitir voucher/i })).toBeInTheDocument()
      expect(screen.queryByText(/^Últimos vouchers/)).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(listVouchers).not.toHaveBeenCalled()
    })

    it('canIssueVouchers com canReadQrCodeAndCode: "Últimos vouchers" aparece e é buscado', async () => {
      currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode']
      renderHome()

      await screen.findByRole('heading', { name: 'Operacional' })
      expect(screen.getByText('Últimos vouchers da sala')).toBeInTheDocument()
      await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    })
  })
  // ——— PP-106 ———

  describe('PP-106 — Início com os números do contexto', () => {
    it('Administrativo: indicadores do mês, com empresa e salas do contexto, e ativos só os ativos (AC2)', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      Object.assign(ctx, { companyId: 'c1', unitIds: ['u1'] })
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [
          establishment({
            issuedCount: 10,
            consumedCount: 4,
            quantitativeConsumedCount: 2,
            quantitativeIssuedCount: 2,
          }),
          establishment({
            establishment: { id: 'e2', name: 'Inativo' },
            active: false,
            issuedCount: 0,
            consumedCount: 0,
          }),
          establishment({
            establishment: { id: 'e3', name: 'Outro' },
            issuedCount: 0,
            consumedCount: 0,
          }),
        ],
      })
      renderHome()

      const section = await sectionOf('Administrativo')
      await waitFor(() =>
        expect(getDashboardSummary).toHaveBeenCalledWith({
          from: '2026-09',
          to: '2026-09',
          company: 'c1',
          salesUnit: ['u1'],
        }),
      )
      const metric = (label: string) =>
        within(section).getByText(label).closest('div') as HTMLElement
      // Decisão do dono (PP-25, 30/10): Emitidos segue a regra de Consumidos —
      // só o financeiro (10 − 2), com os quantitativos ao lado.
      await waitFor(() =>
        expect(metric('Vouchers emitidos')).toHaveTextContent(/^Vouchers emitidos8/),
      )
      expect(metric('Vouchers emitidos')).toHaveTextContent('+ 2 quantitativos')
      // A nota é a do PP-25: na cor do selo e lida com o número pelo leitor de tela.
      expect(metric('Vouchers emitidos').querySelector('.sr-only')).toHaveTextContent(
        '(+ 2 quantitativos)',
      )
      expect(metric('Vouchers emitidos').querySelector('.text-quantitative')).not.toBeNull()
      expect(metric('Vouchers consumidos')).toHaveTextContent('+ 2 quantitativos')
      // 4 / (10 − 2 quantitativos emitidos) = 50%.
      expect(metric('Taxa de uso')).toHaveTextContent('50,0%')
      expect(metric('Estabelecimentos ativos')).toHaveTextContent(/^Estabelecimentos ativos2/)
      expect(metric('Estabelecimentos ativos')).toHaveTextContent(
        '+1 inativo com extrato no período',
      )
      expect(metric('Repasse do mês')).toHaveTextContent('R$ 150,00')
      // Mini-gráfico: os últimos 6 meses até o período, no mesmo recorte.
      expect(getDashboardSeries).toHaveBeenCalledWith({
        from: '2026-04',
        to: '2026-09',
        company: 'c1',
        salesUnit: ['u1'],
      })
    })

    it('vínculo único: a empresa não vai (o token já recorta) e o repasse não fica recortado', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      Object.assign(ctx, { mode: 'fixed', companyId: 'c1' })
      renderHome()
      await waitFor(() =>
        expect(getDashboardSummary).toHaveBeenCalledWith({ from: '2026-09', to: '2026-09' }),
      )
    })

    it('com recorte de empresa/sala, o repasse do mês diz que está indisponível (D-T16-12)', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      Object.assign(ctx, { companyId: 'c1' })
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: true,
        establishments: [
          establishment({
            statements: [{ period: '2026-09', status: 'OPEN', totalDueCents: null }],
          }),
        ],
      })
      renderHome()
      const section = await sectionOf('Administrativo')
      const metric = (label: string) =>
        within(section).getByText(label).closest('div') as HTMLElement
      await waitFor(() =>
        expect(metric('Repasse do mês')).toHaveTextContent(
          /Indisponível com recorte de empresa\/sala/,
        ),
      )
      expect(metric('Repasse do mês')).not.toHaveTextContent(/R\$/)
    })

    it('com recorte de empresa/sala, "Estabelecimentos ativos" não mostra a contagem do tenant inteiro', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      currentCanViewMonetaryTotals = true
      Object.assign(ctx, { companyId: 'c1' })
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: true,
        establishments: [establishment()],
      })
      renderHome()
      const section = await sectionOf('Administrativo')
      const metric = (label: string) =>
        within(section).getByText(label).closest('div') as HTMLElement
      await waitFor(() =>
        expect(metric('Estabelecimentos ativos')).toHaveTextContent(
          /Indisponível com recorte de empresa\/sala/,
        ),
      )
      // O valor é o traço, nunca a contagem (1 aqui) que o summary traria.
      expect(within(metric('Estabelecimentos ativos')).getByText('—')).toBeInTheDocument()
      expect(metric('Estabelecimentos ativos')).not.toHaveTextContent(/^Estabelecimentos ativos1/)
    })

    it('Administrativo com extratos: pendências de NF (há mais de 7 dias e recebidas)', async () => {
      currentFlags = ['canManageUsers', 'canReviewStatements']
      const old = new Date(Date.now() - 10 * 86_400_000).toISOString()
      const recent = new Date(Date.now() - 86_400_000).toISOString()
      vi.mocked(listStatements).mockImplementation((params = {}) =>
        Promise.resolve(
          params.status === 'PENDING_ATTACHMENT'
            ? {
                items: [
                  { id: 's1', statusChangedAt: old },
                  { id: 's2', statusChangedAt: recent },
                ] as never,
                total: 2,
                limit: 200,
                offset: 0,
              }
            : { items: [], total: params.status === 'SUBMITTED' ? 4 : 0, limit: 1, offset: 0 },
        ),
      )
      renderHome()
      const section = await sectionOf('Administrativo')
      const awaiting = await within(section).findByText('Aguardando NF há mais de 7 dias')
      await waitFor(() => expect(awaiting.closest('a')).toHaveTextContent(/dias1$/))
      expect(awaiting.closest('a')).toHaveAttribute('href', '/financeiro?status=PENDING_ATTACHMENT')
      expect(listStatements).toHaveBeenCalledWith({
        status: 'PENDING_ATTACHMENT',
        sort: 'statusChangedAt',
        limit: 200,
      })
      const received = within(section).getByText('NF recebida aguardando análise')
      await waitFor(() => expect(received.closest('a')).toHaveTextContent(/análise4$/))
    })

    it('Admin + Financeiro: "Repasse do mês" aparece uma vez só (blocos somados, sem repetir)', async () => {
      currentFlags = [
        'canManageUsers',
        'canViewMonthlyHistory',
        'canReviewStatements',
        'canViewDetailedStatement',
      ]
      currentCanViewMonetaryTotals = true
      renderHome()
      await sectionOf('Financeiro')
      expect(screen.getAllByText('Repasse do mês')).toHaveLength(1)
      const admin = await sectionOf('Administrativo')
      expect(within(admin).getByText('Repasse do mês')).toBeInTheDocument()
      // Mini-gráfico também uma vez só.
      expect(screen.getAllByText('Últimos 6 meses')).toHaveLength(1)
    })

    it('Financeiro: repasse, pendente de pagamento, aging e extratos mudados recentemente', async () => {
      currentFlags = ['canReviewStatements', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      vi.mocked(getAging).mockResolvedValue({
        rows: [
          { bucket: '0-30', count: 2, totalDueCents: 1000 },
          { bucket: '31-60', count: 0, totalDueCents: 0 },
          { bucket: '60+', count: 1, totalDueCents: 500 },
        ],
        totals: { count: 3, totalDueCents: 1500 },
      })
      vi.mocked(listStatements).mockImplementation((params = {}) =>
        Promise.resolve(
          params.sort === '-statusChangedAt'
            ? {
                items: [
                  {
                    id: 's9',
                    period: '2026-09',
                    status: 'APPROVED',
                    statusChangedAt: '2026-10-01T00:00:00Z',
                    establishment: { id: 'e1', name: 'Bar do Lago', city: 'X' },
                  },
                ] as never,
                total: 1,
                limit: 5,
                offset: 0,
              }
            : params.withTotals
              ? {
                  items: [],
                  total: 2,
                  limit: 1,
                  offset: 0,
                  totals: {
                    count: 2,
                    consumedCount: 0,
                    issuedCount: 0,
                    expiredCount: 0,
                    sumCents: 25000,
                  },
                }
              : { items: [], total: 0, limit: 1, offset: 0 },
        ),
      )
      renderHome()
      const section = await sectionOf('Financeiro')
      expect(await within(section).findByText('R$ 250,00')).toBeInTheDocument()
      expect(within(section).getByText('2 extratos aprovados')).toBeInTheDocument()
      expect(await within(section).findByText('Mais de 60 dias')).toBeInTheDocument()
      expect(await within(section).findByText('Bar do Lago · 2026-09')).toHaveAttribute(
        'href',
        '/financeiro/extratos/e1/2026-09',
      )
      expect(within(section).getByText('Repasse do mês')).toBeInTheDocument()
      expect(getAging).toHaveBeenCalledWith()
    })

    it('aging com structureFiltered (PP-752): o widget avisa que é só o consumo visível, sem exceções', async () => {
      currentFlags = ['canReviewStatements', 'canViewMonthlyHistory']
      currentCanViewMonetaryTotals = true
      vi.mocked(getAging).mockResolvedValue({
        rows: [
          { bucket: '0-30', count: 1, totalDueCents: 500 },
          { bucket: '31-60', count: 0, totalDueCents: 0 },
          { bucket: '60+', count: 0, totalDueCents: 0 },
        ],
        totals: { count: 1, totalDueCents: 500 },
        structureFiltered: true,
      })
      renderHome()
      const section = await sectionOf('Financeiro')
      expect(
        await within(section).findByText(/só o consumo dos vouchers que você vê, sem as exceções/),
      ).toBeInTheDocument()
    })

    it('Financeiro sem canViewMonthlyHistory: nem aging nem resumo são chamados (sem 403)', async () => {
      currentFlags = ['canReviewStatements']
      renderHome()
      await sectionOf('Financeiro')
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(getAging).not.toHaveBeenCalled()
      expect(getDashboardSummary).not.toHaveBeenCalled()
      expect(getDashboardSeries).not.toHaveBeenCalled()
    })

    it('Administrativo: summary que falha não vira "Nenhum faturamento no período"', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      vi.mocked(getDashboardSummary).mockRejectedValue(new Error('falhou'))
      renderHome()
      expect(
        await screen.findByText('Não foi possível carregar os faturamentos.'),
      ).toBeInTheDocument()
      expect(screen.queryByText('Nenhum faturamento no período.')).not.toBeInTheDocument()
    })

    it('Financeiro: "Pendente de pagamento" que falha mostra erro com retry, não um "—"', async () => {
      currentFlags = ['canReviewStatements']
      vi.mocked(listStatements).mockImplementation((params = {}) =>
        params.status === 'APPROVED' && params.withTotals
          ? Promise.reject(new Error('falhou'))
          : Promise.resolve({ items: [], total: 0, limit: 1, offset: 0 }),
      )
      renderHome()
      const section = await sectionOf('Financeiro')
      await waitFor(() => {
        const label = within(section).getByText('Pendente de pagamento (todos os meses)')
        const card = label.closest('div') as HTMLElement
        expect(within(card).getByRole('alert')).toHaveTextContent('Falha ao carregar')
      })
    })

    it('Operacional: emitidos e consumidos da sala no mês, e a vencer em 7 dias', async () => {
      currentFlags = ['canIssueVouchers', 'canReadQrCodeAndCode']
      Object.assign(ctx, { companyId: 'c1', unitIds: ['u1'] })
      const soon = new Date(Date.now() + 2 * 86_400_000).toISOString()
      const later = new Date(Date.now() + 30 * 86_400_000).toISOString()
      vi.mocked(listVouchers).mockImplementation((params = {}) =>
        Promise.resolve(
          params.sort === 'expiresAt'
            ? {
                items: [voucher({ expiresAt: soon }), voucher({ id: 'v2', expiresAt: later })],
                total: 2,
                limit: 50,
                offset: 0,
              }
            : params.status === 'CONSUMED'
              ? { items: [], total: 7, limit: 1, offset: 0 }
              : { items: [], total: params.limit === 1 ? 12 : 0, limit: 1, offset: 0 },
        ),
      )
      renderHome()
      const section = await sectionOf('Operacional')
      const metric = (label: string) =>
        within(section).getByText(label).closest('div') as HTMLElement
      await waitFor(() => expect(metric('Emitidos pela sala')).toHaveTextContent('12'))
      expect(metric('Consumidos na sala')).toHaveTextContent('7')
      await waitFor(() =>
        expect(
          within(section).getByText('Vouchers a vencer em 7 dias').closest('a'),
        ).toHaveTextContent(/dias1$/),
      )
      expect(listVouchers).toHaveBeenCalledWith({
        period: '2026-09',
        limit: 1,
        company: 'c1',
        salesUnit: ['u1'],
      })
      expect(listVouchers).toHaveBeenCalledWith({
        status: 'CONSUMED',
        period: '2026-09',
        limit: 1,
        company: 'c1',
        salesUnit: ['u1'],
      })
    })
  })

  // PP-829 (parte web do PP-773): a API OMITE `totalDueCents` para quem não
  // tem acesso ao extrato detalhado. Ausência é traço, nunca "R$ 0,00".
  describe('PP-829 — valor ausente no resumo', () => {
    const billed = (statements: EstablishmentDashboardSummary['statements']) =>
      establishment({ lastConsumptionAt: '2026-09-10T12:00:00.000Z', statements })

    async function adminMetric(label: string): Promise<HTMLElement> {
      const section = await sectionOf('Administrativo')
      await waitFor(() =>
        expect(within(section).getByText('Vouchers emitidos')).toBeInTheDocument(),
      )
      return within(section).getByText(label).closest('div') as HTMLElement
    }

    it('API nova sem o campo: "Repasse do mês" e faturamentos recentes sem nenhum R$', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [billed([{ period: '2026-09', status: 'PAID' }])],
      })
      renderHome()
      const section = await sectionOf('Administrativo')
      await waitFor(() =>
        expect(within(section).getByText('Estabelecimento 1')).toBeInTheDocument(),
      )
      const payout = await adminMetric('Repasse do mês')
      expect(within(payout).getByText('—')).toBeInTheDocument()
      expect(section).not.toHaveTextContent(/R\$/)
    })

    it('central sem canViewDetailedStatement, API antiga com o campo: nenhum R$ (erra para esconder)', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [billed([{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }])],
      })
      renderHome()
      const section = await sectionOf('Administrativo')
      await waitFor(() =>
        expect(within(section).getByText('Estabelecimento 1')).toBeInTheDocument(),
      )
      // Sem acesso ao valor, o cartão nem entra: seria um "—" permanente.
      expect(within(section).queryByText('Repasse do mês')).toBeNull()
      expect(section).not.toHaveTextContent(/R\$/)
    })

    it('central sem canViewDetailedStatement e período sem extrato: nenhum "R$ 0,00"', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [establishment({ statements: [] })],
      })
      renderHome()
      const section = await sectionOf('Administrativo')
      await adminMetric('Vouchers emitidos')
      expect(within(section).queryByText('Repasse do mês')).toBeNull()
      expect(section).not.toHaveTextContent(/R\$/)
    })

    it('com acesso e período sem extrato: o zero é real e aparece', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [establishment({ statements: [] })],
      })
      renderHome()
      const payout = await adminMetric('Repasse do mês')
      await waitFor(() => expect(payout).toHaveTextContent(/R\$\s*0,00/))
    })

    it('com acesso, API antiga ou nova com o campo: o valor aparece no cartão e nos faturamentos', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [billed([{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }])],
      })
      renderHome()
      const section = await sectionOf('Administrativo')
      const payout = await adminMetric('Repasse do mês')
      await waitFor(() => expect(payout).toHaveTextContent(/R\$\s*50,00/))
      const billing = within(section).getByText('Estabelecimento 1').closest('li') as HTMLElement
      expect(billing).toHaveTextContent(/R\$\s*50,00/)
    })

    it('central limitada por vínculo, sem filtro (PP-758): o aviso fala do vínculo, não de recorte', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory', 'canViewDetailedStatement']
      currentCanViewMonetaryTotals = true
      // O caso real: vínculo único (modo fixo) — a empresa está no contexto,
      // mas não vai à API, e mesmo assim a resposta vem `structureFiltered`.
      Object.assign(ctx, { mode: 'fixed', companyId: 'c1' })
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: true,
        establishments: [billed([{ period: '2026-09', status: 'OPEN', totalDueCents: null }])],
      })
      renderHome()
      await waitFor(() =>
        expect(getDashboardSummary).toHaveBeenCalledWith({ from: '2026-09', to: '2026-09' }),
      )
      const section = await sectionOf('Administrativo')
      const payout = await adminMetric('Repasse do mês')
      await waitFor(() =>
        expect(payout).toHaveTextContent(
          /Indisponível pelo vínculo da sua conta a empresas\/salas/,
        ),
      )
      expect(payout).not.toHaveTextContent(/recorte/)
      const active = within(section)
        .getByText('Estabelecimentos ativos')
        .closest('div') as HTMLElement
      expect(active).toHaveTextContent(/Indisponível pelo vínculo da sua conta a empresas\/salas/)
      expect(section).not.toHaveTextContent(/R\$/)
    })

    it('Financeiro sem canViewDetailedStatement: sem "Repasse do mês"', async () => {
      currentFlags = ['canReviewStatements', 'canViewMonthlyHistory']
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [billed([{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }])],
      })
      renderHome()
      const section = await sectionOf('Financeiro')
      await waitFor(() => expect(getDashboardSeries).toHaveBeenCalled())
      expect(within(section).queryByText('Repasse do mês')).toBeNull()
    })

    it('conta de estabelecimento com canViewMonthlyHistory: vê o próprio valor (regra da API)', async () => {
      currentFlags = ['canManageUsers', 'canViewMonthlyHistory']
      currentUser = centralUser({ establishmentId: 'est-1', permissions: currentFlags })
      currentCanViewMonetaryTotals = true
      vi.mocked(getDashboardSummary).mockResolvedValue({
        range: { from: '2026-09', to: '2026-09' },
        structureFiltered: false,
        establishments: [billed([{ period: '2026-09', status: 'PAID', totalDueCents: 5000 }])],
      })
      renderHome()
      const payout = await adminMetric('Repasse do mês')
      await waitFor(() => expect(payout).toHaveTextContent(/R\$\s*50,00/))
    })
  })
})
