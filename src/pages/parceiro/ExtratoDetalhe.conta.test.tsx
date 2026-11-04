import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtratoDetalhe } from './ExtratoDetalhe'
import { getAccountSummary, listAccountEntries } from '../../features/account/api/account-api'
import { getStatementDetail } from '../../features/statements/api/statements-api'
import type { StatementDetail } from '../../features/statements/types/statement.types'
import { httpError } from '../../lib/errors'

const perm = vi.hoisted(() => ({ monthly: true }))
vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: (p: string) => p === 'canViewMonthlyHistory' && perm.monthly }),
}))
vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: 'est-1' } }),
}))
vi.mock('../../features/statements/api/statements-api', () => ({ getStatementDetail: vi.fn() }))
vi.mock('../../features/account/api/account-api', () => ({
  getAccountSummary: vi.fn(),
  listAccountEntries: vi.fn(),
}))

const detail = {
  id: 's1',
  period: '2026-09',
  status: 'PAID',
  consumedCount: 1,
  consumedTotalCents: 100,
  exceptionsApprovedCount: 0,
  exceptionsTotalCents: 0,
  totalDueCents: 100,
  attachment: null,
  statusChangedAt: '2026-10-02T13:30:00.000Z',
} as StatementDetail

const summary = {
  establishmentId: 'est-1',
  period: '2026-09',
  asOf: '2026-10-28T12:00:00.000Z',
  currentBalanceCents: 7000,
  creditsCents: 9000,
  debitsCents: 2000,
  creditCount: 3,
  debitCount: 1,
  quantitativeCount: 0,
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/parceiro/extratos/s1']}>
        <Routes>
          <Route path="/parceiro/extratos/:id" element={<ExtratoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ExtratoDetalhe · conta do parceiro (PP-577)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    perm.monthly = true
    vi.mocked(getStatementDetail).mockResolvedValue(detail)
    vi.mocked(getAccountSummary).mockResolvedValue(summary as never)
    vi.mocked(listAccountEntries).mockResolvedValue({ items: [], total: 0, limit: 30, offset: 0 })
  })

  it('monta resumo e lançamentos com o período do extrato e o establishmentId da sessão', async () => {
    renderPage()
    expect(await screen.findByText('Conta do parceiro')).toBeInTheDocument()
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeInTheDocument()
    expect(vi.mocked(getAccountSummary)).toHaveBeenCalledWith('est-1', { period: '2026-09' })
    expect(vi.mocked(listAccountEntries)).toHaveBeenCalledWith('est-1', {
      period: '2026-09',
      limit: 30,
      offset: 0,
    })
    expect(document.querySelector('[data-slot="current-balance"]')).toHaveTextContent(/R\$\s*70,00/)
  })

  it('sem canViewMonthlyHistory o resumo mostra só contagens, mesmo que a API mande valores', async () => {
    perm.monthly = false
    renderPage()
    await screen.findByText('Conta do parceiro')
    await screen.findByText(/3 lançamento/)
    expect(document.querySelector('[data-slot="current-balance"]')).toBeNull()
    expect(document.querySelector('[data-slot="period-summary"]')).not.toHaveTextContent(/R\$/)
  })

  it('erro do resumo mostra a mensagem do dicionário só nesse bloco, com "Tentar de novo"', async () => {
    vi.mocked(getAccountSummary).mockRejectedValue(
      httpError('account.summary', 404, { technicalMessage: 'x' }),
    )
    renderPage()
    expect(
      await screen.findByText('Não encontramos a conta deste estabelecimento.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    // O resto do extrato segue na tela.
    expect(screen.getByText('Check-ins')).toBeInTheDocument()
  })
})
