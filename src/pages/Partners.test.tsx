import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Partners } from './Partners'
import type { Establishment } from '../features/establishments/types/establishment.types'
import {
  createEstablishment,
  deactivateEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listBenefits } from '../features/benefits/api/benefits-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateMock }
})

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

// A coluna "Benefícios" opcional lê `benefitsCount` do próprio establishment
// (PP-101); este mock garante que nenhum teste da página bate em /benefits.
vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(),
  getBenefit: vi.fn(),
  createBenefit: vi.fn(),
  updateBenefit: vi.fn(),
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

describe('Partners: linha abre o parceiro (PP-101)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('a primeira célula da linha é um <a href> de verdade para /parceiros/:id', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    const link = await screen.findByRole('link', { name: new RegExp(establishment.name) })
    expect(link).toHaveAttribute('href', '/parceiros/establishment-1')
  })

  it('clicar em outra célula da linha (fora do link) também navega para /parceiros/:id', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    // "Cidade" não é a primeira coluna (o link mora em "Parceiro"), então
    // este clique passa pelo handler de linha do DataTable, não pelo Link.
    fireEvent.click(await screen.findByText(establishment.city))
    expect(navigateMock).toHaveBeenCalledWith('/parceiros/establishment-1')
  })

  it('não mostra mais o botão "Ver detalhes do parceiro"', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ver detalhes do parceiro/i })).toBeNull()
  })

  it('desativar continua funcionando (clique no botão não navega)', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /desativar parceiro/i }))
    expect(await screen.findByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })
})

describe('Partners: filtros na URL (PP-101)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('abre com active=true enviado à API por padrão', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    await waitFor(() =>
      expect(listEstablishments).toHaveBeenCalledWith(expect.objectContaining({ active: 'true' })),
    )
  })

  it('?city=Gramado na URL é enviado à API e sobrevive na tela', async () => {
    renderWithProviders(<Partners />, { user: paganaUser(), route: '/parceiros?city=Gramado' })

    await waitFor(() =>
      expect(listEstablishments).toHaveBeenCalledWith(
        expect.objectContaining({ city: 'Gramado' }),
      ),
    )
    // O filtro não é limpo por render/refetch subsequentes.
    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(listEstablishments).toHaveBeenLastCalledWith(
      expect.objectContaining({ city: 'Gramado' }),
    )
  })

  it('?segment=RESTAURANT na URL é enviado à API e sobrevive na tela', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser(),
      route: '/parceiros?segment=RESTAURANT',
    })

    await waitFor(() =>
      expect(listEstablishments).toHaveBeenCalledWith(
        expect.objectContaining({ segment: 'RESTAURANT' }),
      ),
    )
    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(listEstablishments).toHaveBeenLastCalledWith(
      expect.objectContaining({ segment: 'RESTAURANT' }),
    )
  })
})

describe('Partners: coluna "Benefícios" opcional (PP-101)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('some quando nenhuma linha traz benefitsCount numérico', async () => {
    vi.mocked(listEstablishments).mockResolvedValueOnce({
      items: [establishment],
      total: 1,
      limit: 10,
      offset: 0,
    })

    renderWithProviders(<Partners />, { user: paganaUser() })

    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Benefícios' })).toBeNull()
    expect(listBenefits).not.toHaveBeenCalled()
  })

  it('aparece quando ao menos uma linha traz benefitsCount numérico', async () => {
    const withBenefits: Establishment = {
      ...establishment,
      id: 'establishment-2',
      name: 'Pousada Beta',
      benefitsCount: 3,
    }
    vi.mocked(listEstablishments).mockResolvedValueOnce({
      items: [establishment, withBenefits],
      total: 2,
      limit: 10,
      offset: 0,
    })

    renderWithProviders(<Partners />, { user: paganaUser() })

    expect(await screen.findByText(withBenefits.name)).toBeInTheDocument()
    const headerCell = screen.getByRole('columnheader', { name: 'Benefícios' })
    expect(headerCell).toBeInTheDocument()

    // Escopado à linha da Pousada Beta e à posição da coluna Benefícios (a
    // mesma coluna do cabeçalho), não a um "3" solto em qualquer lugar da
    // tela.
    const row = screen.getByText(withBenefits.name).closest('tr')!
    const headerIndex = Array.from(headerCell.parentElement!.children).indexOf(headerCell)
    const benefitsCell = row.children[headerIndex]
    expect(within(benefitsCell as HTMLElement).getByText('3')).toBeInTheDocument()

    // Sem chamada por linha ao catálogo de benefícios: o dado já vem no establishment.
    expect(listEstablishments).toHaveBeenCalledTimes(1)
    expect(listBenefits).not.toHaveBeenCalled()
  })
})
