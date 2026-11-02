import type { ReactElement } from 'react'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { WorkContextProvider } from '../features/context/WorkContextProvider'
import { FinanceQueue } from './FinanceQueue'
import { listStatements } from '../features/statements/api/statements-api'
import type {
  StatementListItem,
  StatementStatus,
} from '../features/statements/types/statement.types'
import { useListPreferences } from '../hooks/use-list-preferences'

vi.mock('../features/statements/api/statements-api', () => ({
  listStatements: vi.fn(),
}))

// Mesma razão dos outros `pages/*.test.tsx` (PP-469, Task 8): mocka o hook
// inteiro (default 'table') pra ter um ponto único de onde forçar 'cards'.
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

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() =>
    Promise.resolve({
      items: [{ id: 'est-1', name: 'LUGANO', city: 'Gramado' }],
      total: 1,
      limit: 20,
      offset: 0,
    }),
  ),
  getEstablishment: vi.fn(() => Promise.resolve({ id: 'est-1', name: 'LUGANO', city: 'Gramado' })),
}))

function renderQueue(ui: ReactElement, options?: Parameters<typeof renderWithProviders>[1]) {
  return renderWithProviders(<WorkContextProvider>{ui}</WorkContextProvider>, options)
}

function item(over: Partial<StatementListItem>): StatementListItem {
  return {
    id: 's1',
    establishment: { id: 'est-1', name: 'LUGANO', city: 'Gramado' },
    period: '2026-09',
    status: 'SUBMITTED',
    consumedCount: 10,
    exceptionsApprovedCount: 1,
    totalDueCents: 500000,
    statusChangedAt: '2026-09-15T12:00:00.000Z',
    hasAttachment: true,
    ...over,
  }
}

const page = (items: StatementListItem[], total = items.length) => ({
  items,
  total,
  limit: 10,
  offset: 0,
})

function mockByStatus(byStatus: Partial<Record<StatementStatus, StatementListItem[]>>) {
  vi.mocked(listStatements).mockImplementation((params) => {
    const status = params?.status
    const statuses = Array.isArray(status) ? status : status ? [status] : []
    const items = statuses.flatMap((s) => byStatus[s] ?? [])
    return Promise.resolve(page(items))
  })
}

function render(options?: Parameters<typeof renderWithProviders>[1]) {
  return renderQueue(<FinanceQueue />, {
    user: paganaUser({ establishmentId: 'est-x', permissions: ['canReviewStatements'] }),
    ...options,
  })
}

const MONETARY_CATALOG = [
  {
    name: 'canReviewStatements' as const,
    scope: 'gav' as const,
    channel: 'web' as const,
    exposesMonetaryTotals: true,
    description: '',
  },
]

afterEach(() => {
  vi.mocked(listStatements).mockReset()
})

describe('FinanceQueue', () => {
  it('abre na aba "NF recebida" e lista os extratos SUBMITTED', async () => {
    mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
    render()

    expect(await screen.findByText('LUGANO')).toBeInTheDocument()
    await waitFor(() =>
      expect(listStatements).toHaveBeenCalledWith(expect.objectContaining({ status: 'SUBMITTED' })),
    )
  })

  it('a coluna Vouchers leva "+ Q quantitativos" à parte (PP-25)', async () => {
    mockByStatus({ SUBMITTED: [item({ id: 's1', consumedCount: 12, quantitativeCount: 4 })] })
    render()

    const row = (await screen.findByText('LUGANO')).closest('tr')!
    expect(row).toHaveTextContent('+ 4 quantitativos')
  })

  it('mostra o contador de cada aba', async () => {
    mockByStatus({
      SUBMITTED: [item({ id: 's1' })],
      IN_REVIEW: [item({ id: 's2' }), item({ id: 's3' })],
    })
    render()

    const emAnalise = await screen.findByRole('button', { name: /Em análise/ })
    await waitFor(() => expect(within(emAnalise).getByText('(2)')).toBeInTheDocument())
    const nfRecebida = screen.getByRole('button', { name: /NF recebida/ })
    await waitFor(() => expect(within(nfRecebida).getByText('(1)')).toBeInTheDocument())
  })

  it('trocar de aba refaz a consulta com o novo status', async () => {
    const user = userEvent.setup()
    mockByStatus({
      SUBMITTED: [item({ id: 's1' })],
      APPROVED: [item({ id: 's2', status: 'APPROVED' })],
    })
    render()

    await screen.findByText('LUGANO')
    await user.click(screen.getByRole('button', { name: /Aprovadas/ }))

    await waitFor(() =>
      expect(listStatements).toHaveBeenCalledWith(expect.objectContaining({ status: 'APPROVED' })),
    )
  })

  it('aba "A fechar" pede OPEN e CLOSED juntos', async () => {
    const user = userEvent.setup()
    mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
    render()

    await screen.findByText('LUGANO')
    await user.click(screen.getByRole('button', { name: /A fechar/ }))

    await waitFor(() =>
      expect(listStatements).toHaveBeenCalledWith(
        expect.objectContaining({ status: ['OPEN', 'CLOSED'] }),
      ),
    )
  })

  it('filtro de período envia period para a API', async () => {
    const user = userEvent.setup()
    mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
    render()

    await screen.findByText('LUGANO')
    const periodo = screen.getByLabelText('Período')
    await user.type(periodo, '2026-08')

    await waitFor(() =>
      expect(listStatements).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-08' })),
    )
  })

  it('selecionar extratos mostra a contagem e a soma em R$; limpar some com o resumo', async () => {
    const user = userEvent.setup()
    mockByStatus({
      SUBMITTED: [
        item({ id: 's1', totalDueCents: 100000 }),
        item({
          id: 's2',
          totalDueCents: 250000,
          establishment: { id: 'est-2', name: 'GRAMADO SUL', city: 'Gramado' },
        }),
      ],
    })
    render({ permissionsCatalog: MONETARY_CATALOG })

    await screen.findByText('GRAMADO SUL')
    const checkboxes = screen.getAllByRole('checkbox')
    // [0] é o cabeçalho "selecionar todos"; as linhas vêm depois.
    await user.click(checkboxes[1])
    await user.click(checkboxes[2])

    expect(await screen.findByText(/^2 selecionados/)).toBeInTheDocument()
    expect(screen.getByText(/R\$\s*3\.500,00/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Limpar seleção/ }))
    expect(screen.queryByText(/selecionado/)).toBeNull()
  })

  it.each([
    { catalog: [], allowed: false },
    { catalog: MONETARY_CATALOG, allowed: true },
  ])(
    'a coluna Total segue o `meta.requires` genérico (exposesMonetaryTotals: $allowed), não um check dedicado',
    async ({ catalog, allowed }) => {
      mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
      render({ permissionsCatalog: catalog })

      await screen.findByText('LUGANO')
      expect(Boolean(screen.queryByRole('columnheader', { name: 'Total' }))).toBe(allowed)
    },
  )

  it('trocar de página preserva a seleção; trocar de aba (filtro) limpa', async () => {
    const user = userEvent.setup()
    const page1Item = item({ id: 's1', totalDueCents: 100000 })
    const page2Item = item({
      id: 's2',
      totalDueCents: 250000,
      establishment: { id: 'est-2', name: 'GRAMADO SUL', city: 'Gramado' },
    })
    vi.mocked(listStatements).mockImplementation((params) => {
      const onPage2 = (params?.offset ?? 0) > 0
      return Promise.resolve({
        items: [onPage2 ? page2Item : page1Item],
        total: 11, // > limit padrão (10): garante uma segunda página real
        limit: 10,
        offset: params?.offset ?? 0,
      })
    })
    render({ permissionsCatalog: MONETARY_CATALOG })

    await screen.findByText('LUGANO')
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[1])
    expect(await screen.findByText(/^1 selecionado/)).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: /Próxima página/ }))
    await screen.findByText('GRAMADO SUL')
    expect(screen.getByText(/^1 selecionado/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /A fechar/ }))
    expect(screen.queryByText(/selecionado/)).toBeNull()
  })

  it('clique na linha navega para a página do extrato', async () => {
    const user = userEvent.setup()
    mockByStatus({ SUBMITTED: [item({ id: 's1', period: '2026-09' })] })
    render()

    const link = await screen.findByRole('link', { name: /LUGANO/ })
    expect(link).toHaveAttribute('href', '/financeiro/extratos/est-1/2026-09')
    void user
  })

  it('erro de leitura mostra "Tentar novamente"', async () => {
    vi.mocked(listStatements).mockRejectedValue(new Error('boom'))
    render()

    expect(await screen.findByText('Não foi possível carregar a lista.')).toBeInTheDocument()
  })

  it('seletor de colunas: "Parceiro" é essencial e a seleção tem rótulo próprio (PP-468)', async () => {
    mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
    render()
    await screen.findByText('LUGANO')
    await userEvent.click(screen.getByRole('button', { name: /colunas/i }))
    const parceiro = await screen.findByRole('checkbox', { name: 'Parceiro' })
    expect(parceiro).toBeChecked()
    expect(parceiro).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Seleção' })).not.toBeDisabled()
    expect(screen.queryByRole('checkbox', { name: 'select' })).not.toBeInTheDocument()
  })

  // PP-469 (Task 8): `partner` é `cardRole: 'title'`, `status` e `total` são
  // `'highlight'` — a fila não tem coluna de ações distinta da linha (o
  // clique na própria linha/título já leva ao extrato).
  describe('modo cards (PP-469)', () => {
    afterEach(() => {
      vi.mocked(listStatements).mockReset()
      vi.clearAllMocks()
    })

    it('cartão mostra o parceiro como título e status/total em destaque', async () => {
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
        mockByStatus({ SUBMITTED: [item({ id: 's1', totalDueCents: 500000 })] })
        render({ permissionsCatalog: MONETARY_CATALOG })

        expect(await screen.findByText('LUGANO')).toBeInTheDocument()
        expect(screen.queryByRole('table')).not.toBeInTheDocument()
        expect(screen.getByText('Em Análise')).toBeInTheDocument()
        expect(screen.getByText(/R\$\s*5\.000,00/)).toBeInTheDocument()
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

  // PP-470 (Task 5): "Exceções" (contagem secundária, normalmente zero) e
  // "Última mudança" (timestamp secundário à triagem) somem primeiro em telas
  // estreitas.
  describe('priority responsiva (PP-470)', () => {
    it('colunas "Exceções" e "Última mudança" têm priority low (somem até md, só aparecem em lg+)', async () => {
      mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
      render()

      await screen.findByText('LUGANO')
      expect(screen.getByRole('columnheader', { name: 'Exceções' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
      expect(screen.getByRole('columnheader', { name: 'Última mudança' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
    })

    // Achado 1 (revisão final PP-470): a coluna `select` não tinha NENHUMA
    // `priority`, então sumia junto com as colunas `'medium'` (default) entre
    // 640-767px — mesmo com `partner` (a identificação da linha) sempre
    // visível por ser `essential`, a seleção em massa desaparecia nessa
    // faixa de largura. A coluna não tem texto próprio (é um checkbox), por
    // isso localizamos o <th> a partir do checkbox "selecionar todos", não
    // por nome de columnheader.
    it('coluna de seleção em massa nunca ganha classe de ocultação', async () => {
      mockByStatus({ SUBMITTED: [item({ id: 's1' })] })
      render()

      await screen.findByText('LUGANO')
      const selectAll = screen.getByRole('checkbox', {
        name: 'Selecionar todos os extratos desta página',
      })
      const header = selectAll.closest('th')
      expect(header).not.toBeNull()
      expect(header).not.toHaveClass('hidden')
    })
  })
})
