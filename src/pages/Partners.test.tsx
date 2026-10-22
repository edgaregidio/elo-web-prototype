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
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'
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

  it('desativar continua funcionando (clique no botão não navega)', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /desativar parceiro/i }))
    expect(await screen.findByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })

  // PP-101, revisão #88, achado 5 do round 2: a coluna Ações não navegava o
  // CLIQUE NO BOTÃO (teste acima), mas qualquer clique no resto da célula —
  // errar o botão por poucos pixels — ainda caía no handler da linha. A
  // coluna ganhou `data-row-ignore`.
  it('clicar perto do botão, na célula de Ações mas fora dele, não navega', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
    })

    const button = await screen.findByRole('button', { name: /desativar parceiro/i })
    fireEvent.click(button.closest('td')!)
    expect(navigateMock).not.toHaveBeenCalled()
  })

  // PP-101, revisão #88, achado 4 do round 3: sem a capability o botão de
  // ativar/desativar nem renderiza (`<Can>` acima), mas a coluna continuava
  // marcada `interactive` incondicionalmente — virava uma faixa morta, com
  // cursor de mão, que não navegava nem fazia nada. Sem o botão, a célula
  // deve se comportar como o resto da linha.
  it('sem a capability de ativar/desativar, a célula de Ações navega como o resto da linha', async () => {
    renderWithProviders(<Partners />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const row = (await screen.findByText(establishment.name)).closest('tr')!
    const cells = row.querySelectorAll('td')
    fireEvent.click(cells[cells.length - 1])
    expect(navigateMock).toHaveBeenCalledWith('/parceiros/establishment-1')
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

// PP-469 (Task 8): `partner` é `cardRole: 'title'`, `status` é `'highlight'`
// e `actions` (ativar/desativar) é `'actions'`.
describe('Partners — modo cards (PP-469)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('cartão mostra o nome do parceiro como título, o status em destaque e o botão de ação', async () => {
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
      renderWithProviders(<Partners />, {
        user: paganaUser({ capabilities: withCapabilities('establishmentWrites') }),
      })

      const title = await screen.findByText(establishment.name)
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      // `getByText('Ativo')` sozinho bateria também na aba de filtro rápido
      // "Ativo" (ListToolbar) — escopando ao próprio card.
      const card = title.closest('.rounded-2xl') as HTMLElement
      expect(within(card).getByText('Ativo')).toBeInTheDocument()
      expect(within(card).getByRole('button', { name: /desativar parceiro/i })).toBeInTheDocument()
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
