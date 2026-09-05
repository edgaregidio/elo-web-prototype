import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Benefits } from './Benefits'
import type { Benefit } from '../features/benefits/types/benefit.types'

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
  listBenefits: vi.fn(() =>
    Promise.resolve({ items: [benefit], total: 1, limit: 10, offset: 0 }),
  ),
  createBenefit: vi.fn(),
  updateBenefit: vi.fn(),
  removeBenefit: vi.fn(),
  getBenefit: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() =>
    Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 }),
  ),
  getEstablishment: vi.fn(),
}))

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
})
