import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { PartnerDetails } from './PartnerDetails'

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() =>
    Promise.resolve({
      id: 'est-42',
      name: 'Padaria São João',
      document: '11.222.333/0001-44',
      city: 'Goiânia',
      segment: 'BAKERY',
      active: true,
    }),
  ),
  deactivateEstablishment: vi.fn(),
  updateEstablishment: vi.fn(),
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
}))

vi.mock('../features/statements/api/statements-api', () => ({
  listStatements: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
  transitionStatementsBatch: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

/**
 * O atalho da página do parceiro para a conta dele (PP-142, 5.2).
 *
 * O `PartnerDetails` é uma página grande com muito o que fazer; este arquivo só
 * responde duas perguntas — para ONDE o atalho leva, e PARA QUEM ele existe.
 */
const renderPagina = (permissions: Parameters<typeof paganaUser>[0]) =>
  renderWithProviders(
    <Routes>
      <Route path="/partners/:partnerId" element={<PartnerDetails />} />
    </Routes>,
    { user: paganaUser(permissions), initialEntries: ['/partners/est-42'] },
  )

afterEach(() => vi.clearAllMocks())

describe('PartnerDetails — o atalho para a conta do parceiro (5.2)', () => {
  it('leva à conta DO parceiro desta página', async () => {
    renderPagina({ permissions: ['canManageMasterData', 'canReviewStatements'] })

    const atalho = await screen.findByRole('link', { name: /ver conta do parceiro/i })
    expect(atalho).toHaveAttribute('href', '/financeiro/parceiros/est-42/conta')
  })

  it('não existe para quem não revisa extratos — a rota da conta o redirecionaria', async () => {
    renderPagina({ permissions: ['canManageMasterData'] })

    // Espera a página carregar antes de afirmar a ausência.
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('link', { name: /ver conta do parceiro/i })).not.toBeInTheDocument()
  })
})
