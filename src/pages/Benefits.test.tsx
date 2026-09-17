import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Benefits } from './Benefits'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { removeBenefit, updateBenefit } from '../features/benefits/api/benefits-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const benefit: Benefit = {
  id: 'benefit-1',
  name: 'Jantar para Casal',
  valueTierCents: 5000,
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
  removeBenefit: vi.fn(),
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
  it('hides create, edit and delete when the capability is off', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /novo benefício/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /editar benefício/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /excluir benefício/i })).toBeNull()
  })

  it('shows create, edit and delete when the capability is on', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    expect(screen.getByRole('button', { name: /novo benefício/i })).toBeVisible()
    expect(await screen.findByRole('button', { name: /editar benefício/i })).toBeVisible()
    expect(screen.getByRole('button', { name: /excluir benefício/i })).toBeVisible()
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

  // `DELETE /benefits/:id` responde 405 SEMPRE (benefits.controller: "benefits
  // are never deleted"). O front tratava 409 — que nunca chega — e caía num
  // "Não foi possível excluir" que soa como falha transitória.
  it('excluir: 405 diz que benefício não pode ser excluído, e não "tente de novo"', async () => {
    vi.mocked(removeBenefit).mockRejectedValueOnce(apiError(405))

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /excluir benefício/i }))
    await screen.findByText('Remover Benefício?')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Benefício não pode ser excluído',
        expect.stringMatching(/vouchers/i),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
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

  it('editar: 422 VALUE_TIER_NOT_POSITIVE aponta o valor', async () => {
    vi.mocked(updateBenefit).mockRejectedValueOnce(apiError(422, 'VALUE_TIER_NOT_POSITIVE'))

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Valor inválido', expect.stringMatching(/valor/i)),
    )
  })
})
