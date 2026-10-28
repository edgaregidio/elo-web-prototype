import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { DetailedStatement } from './DetailedStatement'
import { MonthlyClosing } from './MonthlyClosing'
import { listStatements } from '../features/statements/api/statements-api'
import { listVouchers } from '../features/vouchers/api/vouchers-api'

/**
 * O atalho da lista do Fechamento para o Extrato Detalhado, de ponta a ponta:
 * as duas telas de verdade, uma navegação de verdade (PP-323). Os testes de
 * cada tela conferem o endereço montado e o endereço lido em separado; este
 * confere que um casa com o outro.
 */
vi.mock('../features/statements/api/statements-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/statements/api/statements-api')>()
  return { ...actual, listStatements: vi.fn() }
})

vi.mock('../features/vouchers/api/vouchers-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/vouchers/api/vouchers-api')>()
  return { ...actual, listVouchers: vi.fn() }
})

const PARCEIROS: Record<string, string> = {
  'est-real': 'Padaria Real',
  'est-outro': 'Bistrô do Outro',
}

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  // Resolve o id PEDIDO, e recusa o que não existe: um mock que devolvesse
  // sempre o mesmo parceiro deixaria passar um atalho com o id errado.
  getEstablishment: vi.fn((id: string) =>
    PARCEIROS[id]
      ? Promise.resolve({ id, name: PARCEIROS[id], city: 'Goiânia' })
      : Promise.reject(new Error(`estabelecimento desconhecido: ${id}`)),
  ),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const mockListStatements = vi.mocked(listStatements)
const mockListVouchers = vi.mocked(listVouchers)

const FINANCEIRO = paganaUser({
  permissions: ['canReviewStatements', 'canViewDetailedStatement'],
})

afterEach(() => vi.clearAllMocks())

describe('Fechamento → Extrato Detalhado pelo atalho da linha (PP-323)', () => {
  it('a tela de destino abre filtrada pelo parceiro e pelo período da linha', async () => {
    const user = userEvent.setup()
    mockListStatements.mockResolvedValue({
      items: [
        {
          id: 'st-1',
          establishment: { id: 'est-outro', name: 'Bistrô do Outro', city: 'Goiânia' },
          period: '2026-08',
          status: 'IN_REVIEW',
          consumedCount: 1,
          exceptionsApprovedCount: 0,
          totalDueCents: 5_000,
          statusChangedAt: '2026-09-01T12:00:00.000Z',
        },
        {
          id: 'st-2',
          establishment: { id: 'est-real', name: 'Padaria Real', city: 'Goiânia' },
          period: '2026-08',
          status: 'IN_REVIEW',
          consumedCount: 3,
          exceptionsApprovedCount: 0,
          totalDueCents: 10_000,
          statusChangedAt: '2026-09-01T12:00:00.000Z',
        },
      ],
      total: 2,
      limit: 200,
      offset: 0,
    })
    mockListVouchers.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    renderWithProviders(
      <Routes>
        <Route path="/financeiro/fechamento" element={<MonthlyClosing />} />
        <Route path="/financeiro/detalhado" element={<DetailedStatement />} />
      </Routes>,
      { user: FINANCEIRO, initialEntries: ['/financeiro/fechamento?period=2026-08'] },
    )

    // O atalho da SEGUNDA linha: o parceiro tem de ser o dela, não o primeiro
    // da lista.
    const atalhos = await screen.findAllByRole('link', { name: /abrir/i })
    await user.click(atalhos[1])

    expect(await screen.findByText('Parceiro: Padaria Real')).toBeInTheDocument()
    expect(screen.getByText('Período (mês): 2026-08')).toBeInTheDocument()
    expect(mockListVouchers.mock.calls.at(-1)?.[0]).toMatchObject({
      establishment: 'est-real',
      period: '2026-08',
      status: 'CONSUMED',
    })
    expect(document.body).not.toHaveTextContent('undefined')
  })
})
