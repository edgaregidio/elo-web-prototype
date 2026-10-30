import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { WorkContextProvider } from '../features/context/WorkContextProvider'
import { Dashboard } from './Dashboard'
import { getDashboardSummary } from '../features/dashboard/api/get-dashboard-summary'
import { recentBillings } from '../features/dashboard/recent-billings'
import { formatCentsBRL } from '../lib/format'
import type { User } from '../features/auth/types/auth.types'
import type { DashboardSummaryResponse } from '../features/dashboard/types/dashboard-summary.types'

vi.mock('../features/dashboard/api/get-dashboard-summary', () => ({
  getDashboardSummary: vi.fn(() =>
    Promise.resolve({ range: { from: '2026-09', to: '2026-09' }, establishments: [] }),
  ),
}))

// O catálogo de permissões vem semeado com `exposesMonetaryTotals: false`; aqui
// `canViewMonthlyHistory` expõe totais monetários, para a coluna de repasse
// aparecer em "Faturamentos Recentes". Via `permissionsCatalog`, não um mock
// à mão do hook: `use-permissions-catalog.ts`'s `select: toCatalog` lê este
// mesmo array cru do cache da query, então o teste fica no formato que o app
// produz de verdade, em vez de reimplementar esse formato aqui.
const PERMISSIONS_CATALOG = [
  {
    name: 'canViewMonthlyHistory' as const,
    scope: 'gav' as const,
    channel: 'web' as const,
    exposesMonetaryTotals: true,
    description: '',
  },
]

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

// A tela lê o período do contexto de trabalho (PP-98, `?periodo=` no
// cabeçalho): todo render precisa do `WorkContextProvider` por baixo.
function renderDashboard(route?: string) {
  return renderWithProviders(
    <WorkContextProvider>
      <Dashboard />
    </WorkContextProvider>,
    {
      user: user(),
      initialEntries: route ? [route] : undefined,
      permissionsCatalog: PERMISSIONS_CATALOG,
    },
  )
}

describe('Dashboard — período do contexto de trabalho (PP-98)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('com ?periodo=2026-09 na URL, getDashboardSummary recebe from = to = o mês inteiro (YYYY-MM)', async () => {
    renderDashboard('/relatorios?periodo=2026-09')

    await waitFor(() =>
      expect(getDashboardSummary).toHaveBeenCalledWith({ from: '2026-09', to: '2026-09' }),
    )
  })

  it('sem período na URL, usa o mês atual como padrão (não fica sem dados)', async () => {
    renderDashboard('/relatorios')

    await waitFor(() => expect(getDashboardSummary).toHaveBeenCalled())
    const call = vi.mocked(getDashboardSummary).mock.calls[0][0]
    // O backend (DashboardQueryDto) só aceita YYYY-MM — nunca YYYY-MM-DD.
    expect(call?.from).toMatch(/^\d{4}-\d{2}$/)
    expect(call?.to).toBe(call?.from)
  })
})

const SUMMARY: DashboardSummaryResponse = {
  range: { from: '2026-09', to: '2026-09' },
  establishments: [
    {
      establishment: { id: 'e1', name: 'Restaurante Alfa' },
      active: true,
      issuedCount: 10,
      consumedCount: 6,
      expiredCount: 1,
      usageRate: 60,
      exceptionRate: null,
      lastConsumptionAt: '2026-09-10T15:00:00.000Z',
      statements: [{ period: '2026-09', status: 'SUBMITTED', totalDueCents: 12345 }],
    },
    {
      establishment: { id: 'e2', name: 'Bar Beta' },
      active: true,
      issuedCount: 20,
      consumedCount: 7,
      expiredCount: 3,
      usageRate: 35,
      exceptionRate: null,
      lastConsumptionAt: '2026-09-20T15:00:00.000Z',
      statements: [{ period: '2026-09', status: 'APPROVED', totalDueCents: 67890 }],
    },
  ],
}

describe('Dashboard — números da API', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function cardValue(label: string): HTMLElement {
    const card = screen.getByText(label).closest('div.bg-card') as HTMLElement
    return within(card).getByRole('heading', { level: 3 })
  }

  it('os cards somam os contadores de todos os estabelecimentos do summary', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce(SUMMARY)
    renderDashboard('/relatorios?periodo=2026-09')

    await screen.findByText('Vouchers Emitidos')
    await waitFor(() => expect(cardValue('Vouchers Emitidos')).toHaveTextContent('30'))
    expect(cardValue('Vouchers Consumidos')).toHaveTextContent('13')
    expect(cardValue('Vouchers Expirados')).toHaveTextContent('4')
    expect(cardValue('Taxa de Uso')).toHaveTextContent('43.3%')
  })

  it('Emitidos segue a regra de Consumidos: só o financeiro, com "+ Q quantitativos" (decisão do dono, 30/10)', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      ...SUMMARY,
      establishments: [
        { ...SUMMARY.establishments[0], quantitativeIssuedCount: 4 },
        { ...SUMMARY.establishments[1], quantitativeIssuedCount: 1 },
      ],
    })
    renderDashboard('/relatorios?periodo=2026-09')

    await screen.findByText('Vouchers Emitidos')
    await waitFor(() => expect(cardValue('Vouchers Emitidos').firstChild?.textContent).toBe('25'))
    // A taxa usa a mesma base financeira: 13 / 25.
    expect(cardValue('Taxa de Uso')).toHaveTextContent('52.0%')
    const card = screen.getByText('Vouchers Emitidos').closest('div.bg-card') as HTMLElement
    // A nota VISÍVEL (linha do ícone), não só a cópia do leitor de tela.
    const visible = card.querySelector('p[aria-hidden="true"]')
    expect(visible).toHaveTextContent('+ 5 quantitativos')
  })

  it('Faturamentos Recentes mostra o parceiro mais recente e seu repasse formatado', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce(SUMMARY)
    renderDashboard('/relatorios?periodo=2026-09')

    const [first] = recentBillings(SUMMARY.establishments)
    const name = await screen.findByText(first.name)
    const row = name.closest('tr') as HTMLElement
    // O Intl separa "R$" do valor com NBSP; o getByText normaliza o espaço do DOM
    // mas não o da string esperada, então comparamos normalizando os dois.
    const expected = formatCentsBRL(first.totalDueCents).replace(/\s/g, ' ')
    expect(
      within(row).getByText((content) => content.replace(/\s/g, ' ') === expected),
    ).toBeInTheDocument()
    // Sanidade: o primeiro é o de faturamento mais recente (Bar Beta).
    expect(first.name).toBe('Bar Beta')
    expect(screen.getByText('Faturamentos Recentes')).toBeInTheDocument()
  })

  it('quando o summary falha, mostra o alerta de erro', async () => {
    vi.mocked(getDashboardSummary).mockRejectedValueOnce(new Error('falhou'))
    renderDashboard('/relatorios?periodo=2026-09')

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o resumo')
    expect(getDashboardSummary).toHaveBeenCalledTimes(1)
  })
})
