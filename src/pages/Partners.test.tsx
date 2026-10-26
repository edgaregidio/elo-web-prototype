import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { Partners } from './Partners'
import type { Establishment } from '../features/establishments/types/establishment.types'
import { listEstablishments } from '../features/establishments/api/establishments-api'
import { useListPreferences } from '../hooks/use-list-preferences'

// Mesma razão do Vouchers.test.tsx: mocka o hook inteiro (default 'table',
// igual ao que a consulta real já resolve no jsdom sem servidor) pra ter um
// ponto único de onde forçar 'cards' no teste de card abaixo.
vi.mock('../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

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
  billingCompany: null,
  statementClosingDay: null,
  statementClosingDayEffectiveFrom: null,
  nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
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
  it('PP-331: nome longo é cortado com reticências e mostra o texto completo no title', async () => {
    const longName = 'Churrascaria Boi na Brasa Premium Resort e Spa Internacional'
    vi.mocked(listEstablishments).mockResolvedValueOnce({
      items: [{ ...establishment, name: longName }],
      total: 1,
      limit: 10,
      offset: 0,
    })
    renderWithProviders(<Partners />, { user: paganaUser() })

    const el = await screen.findByText(longName)
    expect(el).toHaveAttribute('title', longName)
    expect(el).toHaveClass('truncate')
  })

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

// PP-469 (Task 8): `partner` é `cardRole: 'title'` e `status` é `'highlight'`.
// A coluna `actions` (ativar/desativar) saiu com o PP-497 (main): o status do
// parceiro é do TSE, então o cartão não tem mais botão de ação (sync T27).
describe('Partners — modo cards (PP-469)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('cartão mostra o nome do parceiro como título e o status em destaque, sem botão de ação', async () => {
    // `mockReturnValue` persistente (não `Once`): o `DataTable` re-renderiza
    // conforme a consulta sai de pending, e uma 2ª chamada a
    // `useListPreferences` cairia no mock padrão 'table' do topo do arquivo
    // (mesmo cuidado de `DataTable.test.tsx`).
    vi.mocked(useListPreferences).mockReturnValue({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'cards',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    try {
      renderWithProviders(<Partners />, { user: paganaUser() })

      const title = await screen.findByText(establishment.name)
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      // `getByText('Ativo')` sozinho bateria também na aba de filtro rápido
      // "Ativo" (ListToolbar) — escopando ao próprio card.
      const card = title.closest('.rounded-2xl') as HTMLElement
      expect(within(card).getByText('Ativo')).toBeInTheDocument()
      expect(within(card).queryByRole('button', { name: /(des)?ativar parceiro/i })).toBeNull()
    } finally {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    }
  })
})

// PP-470 (Task 5): `segment` é a classificação menos crítica (nome/cidade já
// identificam a linha) e some primeiro em telas estreitas.
describe('Partners — priority responsiva (PP-470)', () => {
  afterEach(() => vi.clearAllMocks())

  it('coluna "Segmento" tem priority low (some até md, só aparece em lg+)', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    await screen.findByText(establishment.name)
    expect(screen.getByRole('columnheader', { name: 'Segmento' })).toHaveClass(
      'hidden',
      'lg:table-cell',
    )
  })

  // Achado 1 (revisão final PP-470): sem `priority: 'high'` na coluna que
  // identifica a linha, ela some junto com todas as colunas `'medium'`
  // (default) entre 640-767px, deixando a tabela sem jeito de saber qual
  // linha é qual.
  it('coluna "Parceiro" (identifica a linha) nunca ganha classe de ocultação', async () => {
    renderWithProviders(<Partners />, { user: paganaUser() })

    await screen.findByText(establishment.name)
    expect(screen.getByRole('columnheader', { name: 'Parceiro' })).not.toHaveClass('hidden')
  })
})
