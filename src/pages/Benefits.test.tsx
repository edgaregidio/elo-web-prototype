import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Benefits } from './Benefits'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { createBenefit, updateBenefit } from '../features/benefits/api/benefits-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const benefit: Benefit = {
  id: 'benefit-1',
  name: 'Jantar para Casal',
  valueOptionsCents: [5000, 10000],
  establishment: { id: 'establishment-1', name: 'Restaurante Sabor Caipira' },
  establishmentId: 'establishment-1',
  defaultValidityDays: 30,
  eligibleKinds: ['COUPLE', 'COMPANY'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() => Promise.resolve({ items: [benefit], total: 1, limit: 10, offset: 0 })),
  createBenefit: vi.fn(),
  updateBenefit: vi.fn(),
  getBenefit: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getEstablishment: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function apiError(status: number, code?: string) {
  return new ApiError({ message: `A API respondeu com status ${status}`, status, code })
}

describe('Benefits', () => {
  it('explica, sob demanda, que o tipo casal/PJ é do voucher e não do benefício', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const toggle = screen.getByRole('button', { name: /casal e para pj/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/brinde emitido/i)).toBeNull()

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/brinde emitido/i)).toBeVisible()
  })

  it('hides create and edit when the capability is off', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /novo benefício/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /editar benefício/i })).toBeNull()
  })

  it('shows create and edit when the capability is on', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    expect(screen.getByRole('button', { name: /novo benefício/i })).toBeVisible()
    expect(await screen.findByRole('button', { name: /editar benefício/i })).toBeVisible()
  })

  // Benefício NÃO se exclui: o TSE é a fonte de verdade do catálogo e a API
  // não tem essa operação por design (`DELETE /benefits/:id` é 405 sempre).
  // O botão existia e só produzia recusa — nem com a capability ele volta.
  it.each([
    ['sem capability', withCapabilities()],
    ['com benefitWrites', withCapabilities('benefitWrites')],
  ])('nunca oferece "Excluir Benefício" (%s)', async (_rotulo, capabilities) => {
    renderWithProviders(<Benefits />, { user: paganaUser({ capabilities }) })

    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /excluir benefício/i })).toBeNull()
  })

  it('renders the "Sincronizado do TSE" badge when the capability is off', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  it('renders the "Sincronizado do TSE" badge when the capability is on', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('editar: 409 TSE_OWNED_RESOURCE_READ_ONLY explica que a edição local está desligada', async () => {
    vi.mocked(updateBenefit).mockRejectedValueOnce(apiError(409, 'TSE_OWNED_RESOURCE_READ_ONLY'))

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        expect.stringMatching(/edição local está desligada/i),
      ),
    )
  })

  it('editar: 422 VALUE_OPTIONS_INVALID aponta a lista de valores', async () => {
    vi.mocked(updateBenefit).mockRejectedValueOnce(apiError(422, 'VALUE_OPTIONS_INVALID'))

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Lista de valores inválida',
        expect.stringMatching(/valor/i),
      ),
    )
  })

  it('a coluna Valor mostra a lista inteira', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    const cell = await screen.findByText(/R\$.50,00 · R\$.100,00/)
    expect(cell).toBeInTheDocument()
  })

  it('o rótulo "Valores possíveis (R$)" está ligado ao campo de valor', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    // Nome acessível, não só associação: um aria-label no input venceria o <label>.
    const campo = await screen.findByRole('textbox', { name: 'Valores possíveis (R$)' })
    expect(campo).toHaveAccessibleName('Valores possíveis (R$)')
  })

  // Prova o payload que a WEB envia, com a API mockada. LIMITAÇÃO CONHECIDA:
  // a API real recusa esse PATCH com 409 TSE_OWNED_RESOURCE_READ_ONLY, porque
  // name/valueOptionsCents/establishmentId/defaultValidityDays são campos do
  // TSE (assertOnlyEloOwnedFields); só eligibleKinds é editável. Pendente de
  // decisão do dono — este teste não afirma que a edição funciona de ponta a ponta.
  it('editar: o payload que a Web envia leva a lista de valores do formulário (a API hoje recusa campos do TSE com 409)', async () => {
    vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Valores possíveis (R$)' }), {
      target: { value: '75,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(updateBenefit).toHaveBeenCalledWith(
        'benefit-1',
        expect.objectContaining({ valueOptionsCents: [5000, 7500, 10000] }),
      ),
    )
  })

  it('criar sem nenhum valor é recusado antes do POST', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
    fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
      target: { value: 'Brinde novo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Informe ao menos um valor', expect.anything()),
    )
    expect(createBenefit).not.toHaveBeenCalled()
  })

  it('editar: rascunho de valor não adicionado recusa o Salvar', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Valores possíveis (R$)' }), {
      target: { value: '75,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Valor não adicionado',
        expect.stringContaining('Adicionar valor'),
      ),
    )
    expect(updateBenefit).not.toHaveBeenCalled()
  })
})
