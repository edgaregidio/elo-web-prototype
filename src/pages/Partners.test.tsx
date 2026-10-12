import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Partners } from './Partners'
import type { Establishment } from '../features/establishments/types/establishment.types'
import {
  createEstablishment,
  deactivateEstablishment,
} from '../features/establishments/api/establishments-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'Restaurante Sabor Caipira',
  document: '12.345.678/0001-00',
  city: 'Caldas Novas - GO',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() =>
    Promise.resolve({ items: [establishment], total: 1, limit: 10, offset: 0 }),
  ),
  listEstablishmentCities: vi.fn(() =>
    Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 }),
  ),
  listEstablishmentSegments: vi.fn(() =>
    Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 }),
  ),
  createEstablishment: vi.fn(),
  updateEstablishment: vi.fn(),
  deactivateEstablishment: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const tseOwned = new ApiError({
  message: 'A API respondeu com status 409',
  status: 409,
  code: 'TSE_OWNED_RESOURCE_READ_ONLY',
})

describe('Partners', () => {
  it('PP-331: nome longo é cortado com reticências e mostra o texto completo no title', async () => {
    const longName = 'Churrascaria Boi na Brasa Premium Resort e Spa Internacional'
    vi.mocked(
      (await import('../features/establishments/api/establishments-api')).listEstablishments,
    ).mockResolvedValueOnce({
      items: [{ ...establishment, name: longName }],
      total: 1,
      limit: 10,
      offset: 0,
    })
    renderWithProviders(<Partners />, { user: paganaUser({ capabilities: withCapabilities() }) })

    const el = await screen.findByText(longName)
    expect(el).toHaveAttribute('title', longName)
    expect(el).toHaveClass('truncate')
  })

  it('hides create and deactivate when the capability is off', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /novo parceiro/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /desativar parceiro/i })).toBeNull()
  })

  it('shows them when the capability is on', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })

    expect(screen.getByRole('button', { name: /novo parceiro/i })).toBeVisible()
    expect(await screen.findByRole('button', { name: /desativar parceiro/i })).toBeVisible()
  })

  it('renders the "Sincronizado do TSE" badge when the capability is off', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  it('renders the "Sincronizado do TSE" badge when the capability is on', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })
    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('criar: 409 TSE_OWNED_RESOURCE_READ_ONLY diz que a escrita local está desligada', async () => {
    vi.mocked(createEstablishment).mockRejectedValueOnce(tseOwned)

    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })

    fireEvent.click(screen.getByRole('button', { name: /novo parceiro/i }))
    fireEvent.change(screen.getByPlaceholderText('Ex: Restaurante Sabor Caipira'), {
      target: { value: 'Pousada Nova' },
    })
    fireEvent.change(screen.getByPlaceholderText('00.000.000/0001-00'), {
      target: { value: '11.111.111/0001-11' },
    })
    fireEvent.change(screen.getByPlaceholderText('Caldas Novas - GO'), {
      target: { value: 'Rio Quente - GO' },
    })
    fireEvent.change(screen.getByPlaceholderText('Ex: RESTAURANT, HOTEL'), {
      target: { value: 'HOTEL' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar parceiro' }))

    await waitFor(() => expect(createEstablishment).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Falha ao criar parceiro',
        expect.stringMatching(/edição local está desligada/i),
      ),
    )
  })

  it('desativar: 409 TSE_OWNED_RESOURCE_READ_ONLY manda desativar no TSE', async () => {
    vi.mocked(deactivateEstablishment).mockRejectedValueOnce(tseOwned)

    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /desativar parceiro/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(deactivateEstablishment).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro de atualização',
        expect.stringMatching(/TSE/),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })
})
