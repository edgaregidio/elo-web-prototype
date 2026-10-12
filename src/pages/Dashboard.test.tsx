import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { WorkContextProvider } from '../features/context/WorkContextProvider'
import { Dashboard } from './Dashboard'
import { getDashboardSummary } from '../features/dashboard/api/get-dashboard-summary'
import type { User } from '../features/auth/types/auth.types'

vi.mock('../features/dashboard/api/get-dashboard-summary', () => ({
  getDashboardSummary: vi.fn(() =>
    Promise.resolve({ range: { from: '2026-09', to: '2026-09' }, establishments: [] }),
  ),
}))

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
    { user: user(), initialEntries: route ? [route] : undefined },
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
