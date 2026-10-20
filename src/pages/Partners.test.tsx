import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { Partners } from './Partners'
import type { Establishment } from '../features/establishments/types/establishment.types'
import { listEstablishments } from '../features/establishments/api/establishments-api'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateMock }
})

// O provider de verdade vive no DefaultLayout (PP-98); aqui só a forma do
// contexto que `Partners` consome (`withCompany` no `getRowHref`, achado 3
// do round 3).
const workContext = vi.hoisted(() => ({
  companyId: null as string | null,
  companyExplicit: false,
}))
vi.mock('../features/context/use-work-context', () => ({
  useWorkContext: () => ({
    companyId: workContext.companyId,
    companyExplicit: workContext.companyExplicit,
  }),
}))

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'Restaurante Sabor Caipira',
  document: '12.345.678/0001-00',
  city: 'Caldas Novas - GO',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: null,
  companies: [],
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
}))

describe('Partners', () => {
  it('é somente leitura: sem botão de criar nem de ativar/desativar', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /novo parceiro/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /(des)?ativar parceiro/i })).toBeNull()
  })

  it('renderiza o selo "Sincronizado do TSE"', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })
    expect(await screen.findByText(establishment.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })
})

describe('Partners: linha abre o parceiro (PP-101)', () => {
  afterEach(() => {
    vi.clearAllMocks()
    workContext.companyId = null
    workContext.companyExplicit = false
  })

  it('a primeira célula da linha é um <a href> de verdade para /parceiros/:id', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    const link = await screen.findByRole('link', { name: new RegExp(establishment.name) })
    expect(link).toHaveAttribute('href', '/parceiros/establishment-1')
  })

  // PP-101, revisão #88, achado 3 do round 3: sem `?empresa` no href, abrir
  // o parceiro em nova aba (Ctrl/Cmd/middle-click) perdia a empresa escolhida
  // nesta aba — a aba nova não tem `sessionCompany` e cairia no localStorage
  // (desatualizado) ou na primeira empresa.
  it('carrega a empresa escolhida nesta sessão no href, como o GlobalSearch', async () => {
    workContext.companyId = 'c-sul'
    workContext.companyExplicit = true
    renderWithProviders(<Partners />, { user: paganaUser() })

    const link = await screen.findByRole('link', { name: new RegExp(establishment.name) })
    expect(link).toHaveAttribute('href', '/parceiros/establishment-1?empresa=c-sul')
  })

  it('não leva a empresa que veio só do padrão ou da guardada (review do #87)', async () => {
    workContext.companyId = 'c-sul'
    workContext.companyExplicit = false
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
    renderWithProviders(<Partners />, {
      user: paganaUser(),
      initialEntries: ['/parceiros?city=Gramado'],
    })

    await waitFor(() =>
      expect(listEstablishments).toHaveBeenCalledWith(expect.objectContaining({ city: 'Gramado' })),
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
      initialEntries: ['/parceiros?segment=RESTAURANT'],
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
