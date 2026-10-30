import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders'
import type { User } from '../../features/auth/types/auth.types'
import { ContextBar } from '../../features/context/ContextBar'
import { WorkContextProvider } from '../../features/context/WorkContextProvider'
import { getDashboardSummary } from '../../features/dashboard/api/get-dashboard-summary'
import { AdminBlock } from './AdminBlock'

vi.mock('../../features/dashboard/api/get-dashboard-summary', () => ({
  getDashboardSummary: vi.fn(() =>
    Promise.resolve({ range: { from: '2026-08', to: '2026-08' }, establishments: [] }),
  ),
}))

vi.mock('../../features/companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../features/companies/api/companies-api')>()
  return { ...actual, listCompanies: vi.fn(), listCompanyUnits: vi.fn() }
})

const admin: User = {
  id: 'u1',
  tenant: 'gav',
  establishmentId: null,
  permissions: ['canManageUsers', 'canViewMonthlyHistory'],
  pagana: false,
  memberships: [
    { company: { id: 'c-par', name: 'PORTO ALTO RESORT' }, allUnits: false, units: [] },
  ],
}

// I3 (decisão do dono, PP-98 PR3): com o seletor de período no cabeçalho do
// Início, o resumo Administrativo segue o `?periodo=` da URL — o shell real
// (WorkContextProvider + ContextBar), sem mockar o contexto.
describe('AdminBlock — período do cabeçalho (I3)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('/?periodo=2026-08: o cabeçalho mostra 2026-08 e o resumo pede from=to=2026-08', async () => {
    renderWithProviders(
      <WorkContextProvider>
        <ContextBar />
        <AdminBlock />
      </WorkContextProvider>,
      { user: admin, initialEntries: ['/?periodo=2026-08'] },
    )

    expect(screen.getByLabelText('Período')).toHaveValue('2026-08')
    await waitFor(() =>
      expect(getDashboardSummary).toHaveBeenCalledWith({ from: '2026-08', to: '2026-08' }),
    )
    expect(getDashboardSummary).not.toHaveBeenCalledWith(
      expect.not.objectContaining({ from: '2026-08' }),
    )
  })
})

describe('AdminBlock — quantitativos no resumo (PP-95)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  const row = (quantitativeConsumedCount?: number) => ({
    establishment: { id: 'e1', name: 'Bar' },
    active: true,
    issuedCount: 5,
    consumedCount: 3,
    expiredCount: 0,
    usageRate: null,
    exceptionRate: null,
    lastConsumptionAt: null,
    statements: [],
    ...(quantitativeConsumedCount === undefined ? {} : { quantitativeConsumedCount }),
  })

  function renderBlock() {
    return renderWithProviders(
      <WorkContextProvider>
        <AdminBlock />
      </WorkContextProvider>,
      { user: admin, initialEntries: ['/?periodo=2026-08'] },
    )
  }

  it('Q > 0: "+ Q quantitativos" aparece junto dos consumidos, e o número não muda', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      range: { from: '2026-08', to: '2026-08' },
      establishments: [row(2)],
    })
    renderBlock()

    const note = await screen.findByText('+ 2 quantitativos')
    const card = note.closest('div')!
    expect(within(card).getByText('Vouchers Consumidos')).toBeInTheDocument()
    expect(card.querySelector('dd')?.firstChild?.textContent).toBe('3')
  })

  it('Emitidos: só o financeiro, com "+ Q quantitativos" (decisão do dono, 30/10)', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      range: { from: '2026-08', to: '2026-08' },
      establishments: [{ ...row(), quantitativeIssuedCount: 1 }],
    })
    renderBlock()

    const note = await screen.findByText('+ 1 quantitativo')
    const card = note.closest('div')!
    expect(within(card).getByText('Vouchers Emitidos')).toBeInTheDocument()
    expect(card.querySelector('dd')?.firstChild?.textContent).toBe('4')
  })

  it('a nota é lida como um parêntese, não colada ao número', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      range: { from: '2026-08', to: '2026-08' },
      establishments: [{ ...row(2), quantitativeIssuedCount: 1 }],
    })
    renderBlock()

    const issued = (await screen.findByText('Vouchers Emitidos')).parentElement!
    expect(issued.querySelector('dd .sr-only')?.textContent).toBe(' (+ 1 quantitativo)')
    expect(issued.querySelectorAll('dd .sr-only')).toHaveLength(1)
    const consumed = screen.getByText('Vouchers Consumidos').parentElement!
    expect(consumed.querySelector('dd .sr-only')?.textContent).toBe(' (+ 2 quantitativos)')
    expect(consumed.querySelectorAll('dd .sr-only')).toHaveLength(1)
  })

  it('Q = 0 ou campo ausente: nenhuma menção a quantitativo', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValueOnce({
      range: { from: '2026-08', to: '2026-08' },
      establishments: [row(0), { ...row(), establishment: { id: 'e2', name: 'Café' } }],
    })
    renderBlock()

    await screen.findByText('Vouchers Consumidos')
    expect(screen.queryByText(/quantitativo/i)).toBeNull()
  })
})

// Os atalhos filtram por PREFIXO DE ROTA (`/usuarios`, `/relatorios`,
// `/brindes/`), não pelo rótulo do grupo/folha no menu — `canManageMasterData`
// também libera "Parceiros" em `nav-items.ts` (via `PARTNERS_READ`), que não é
// uma área administrativa e não deve aparecer aqui.
describe('AdminBlock — atalhos por prefixo de rota, não por rótulo', () => {
  afterEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('canManageMasterData: mostra só os atalhos de Brindes, nunca Parceiros', async () => {
    const user: User = {
      id: 'u2',
      tenant: 'gav',
      establishmentId: null,
      permissions: ['canManageMasterData'],
      pagana: false,
      memberships: [
        { company: { id: 'c-par', name: 'PORTO ALTO RESORT' }, allUnits: false, units: [] },
      ],
    }

    renderWithProviders(
      <WorkContextProvider>
        <AdminBlock />
      </WorkContextProvider>,
      { user, initialEntries: ['/'] },
    )

    const nav = await screen.findByRole('navigation', { name: 'Atalhos administrativos' })
    const links = within(nav).getAllByRole('link')
    const hrefs = links.map((link) => link.getAttribute('href'))

    // Mesma regra do SidebarLeft (review do #86): com 1 vínculo a empresa
    // vem do padrão, não de uma escolha, e fica fora dos links.
    expect(hrefs).toEqual(
      expect.arrayContaining(['/brindes/pj', '/brindes/casais', '/brindes/funcionarios']),
    )
    expect(hrefs).not.toContain('/parceiros')
    expect(hrefs).not.toContain('/parceiros/beneficios')
  })
})
