import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { PartnerFinancialTab } from './PartnerFinancialTab'
import { ApiError } from '../../../lib/api/api-error'
import { listStatements } from '../../statements/api/statements-api'
import type { StatementListItem } from '../../statements/types/statement.types'
import { useListPreferences } from '../../../hooks/use-list-preferences'

vi.mock('../../statements/api/statements-api', () => ({ listStatements: vi.fn() }))

// Mesma razão dos `pages/*.test.tsx` (PP-469, Task 8): mocka o hook inteiro
// (default 'table') pra ter um ponto único de onde forçar 'cards'.
vi.mock('../../../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

let monetary = true
vi.mock('../../auth/hooks/use-permissions-catalog', () => {
  // O hook devolve a lista crua de `GET /permissions`. Uma referência por
  // valor de `monetary`, estável entre renders como a do TanStack.
  const cache = new Map<boolean, unknown>()
  const catalogFor = (exposes: boolean) => {
    if (!cache.has(exposes)) {
      const definitions = [
        {
          name: 'canManageMasterData',
          scope: 'gav',
          channel: 'web',
          exposesMonetaryTotals: exposes,
          description: '',
        },
        // Só o teste do fluxo de pagamento dá esta permissão ao usuário.
        {
          name: 'canReviewStatements',
          scope: 'gav',
          channel: 'web',
          exposesMonetaryTotals: false,
          description: '',
        },
      ]
      cache.set(exposes, definitions)
    }
    return cache.get(exposes)
  }
  return {
    usePermissionsCatalog: () => ({
      data: catalogFor(monetary),
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }),
  }
})

function st(over: Partial<StatementListItem>): StatementListItem {
  return {
    id: 's',
    period: '2026-09',
    status: 'SUBMITTED',
    consumedCount: 3,
    exceptionsApprovedCount: 1,
    totalDueCents: 123456,
    statusChangedAt: '2026-09-15T12:00:00.000Z',
    ...over,
  }
}

const ALL = [
  st({ id: 'a', period: '2025-11', status: 'PAID', attachment: { key: 'k', present: true } }),
  st({ id: 'b', period: '2026-09', status: 'SUBMITTED' }),
  st({ id: 'c', period: '2026-08', status: 'PAID' }),
]
const page = (items: StatementListItem[]) => ({ items, total: items.length, limit: 200, offset: 0 })

function Probe() {
  const { search } = useLocation()
  return <div data-testid="search">{search}</div>
}

function render(route = '/parceiros/p1/financeiro', permissions = ['canManageMasterData']) {
  return renderWithProviders(
    <>
      <PartnerFinancialTab partnerId="p1" />
      <Probe />
    </>,
    {
      user: paganaUser({ permissions }),
      initialEntries: [route],
    },
  )
}

afterEach(() => {
  vi.mocked(listStatements).mockReset()
  monetary = true
})

describe('PartnerFinancialTab', () => {
  it('lista por período desc, com total só para quem vê totais', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render()
    await screen.findByText('09/2026')
    const rows = screen.getAllByRole('row')
    const body = rows.slice(1).map((r) => r.textContent ?? '')
    expect(body[0]).toContain('09/2026')
    expect(body[1]).toContain('08/2026')
    expect(body[2]).toContain('11/2025')
    expect(body[0]).toContain('Em Análise')
    expect(screen.getAllByText(/1\.234,56/).length).toBeGreaterThan(0)
    // A coluna 'total' não tem mais um check dedicado — ela é uma entrada
    // incondicional do array de colunas, gated por
    // `meta: { requires: { exposesMonetaryTotals: true } }` e filtrada pelo
    // `DataTable` via `can()` (mesmo catálogo mockado acima).
    expect(screen.getByRole('columnheader', { name: 'Total' })).toBeInTheDocument()
  })

  it('quantitativos do mês aparecem à parte na coluna Vouchers; sem Q, nada (PP-95)', async () => {
    vi.mocked(listStatements).mockResolvedValue(
      page([
        st({ id: 'b', period: '2026-09', quantitativeCount: 2 }),
        st({ id: 'c', period: '2026-08', quantitativeCount: 0 }),
        st({ id: 'a', period: '2025-11' }),
      ]),
    )
    render()
    await screen.findByText('09/2026')
    const body = screen
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.textContent ?? '')
    expect(body[0]).toContain('+ 2 quantitativos')
    // Uma nota visível (a cópia `sr-only` do leitor de tela não conta).
    expect(
      screen.getAllByText(/quantitativo/i).filter((el) => !el.classList.contains('sr-only')),
    ).toHaveLength(1)
  })

  it('oculta a coluna total sem permissão monetária (via `meta.requires: { exposesMonetaryTotals: true }`)', async () => {
    monetary = false
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render()
    await screen.findByText('09/2026')
    expect(screen.queryByRole('columnheader', { name: 'Total' })).toBeNull()
    expect(screen.queryByText(/1\.234,56/)).toBeNull()
  })

  it('filtro de ano e status escreve na URL e filtra no cliente, sem refazer a consulta', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render()
    await screen.findByText('09/2026')
    const yearSelect = screen.getByLabelText('Ano')
    expect(
      within(yearSelect)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Todos', '2026', '2025'])
    await userEvent.selectOptions(yearSelect, '2025')
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('ano=2025'))
    await waitFor(() => expect(screen.queryByText('09/2026')).toBeNull())
    expect(screen.getByText('11/2025')).toBeTruthy()
    // anos continuam todos disponíveis
    expect(within(screen.getByLabelText('Ano')).getAllByRole('option')).toHaveLength(3)

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'PAID')
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('status=PAID'))
    expect(screen.getByText('11/2025')).toBeTruthy()
    // `allQuery` baixa tudo uma vez; ano/status filtram os mesmos dados em
    // memória — nenhum filtro dispara uma segunda chamada.
    expect(listStatements).toHaveBeenCalledTimes(1)
    expect(listStatements).toHaveBeenCalledWith(
      expect.objectContaining({ establishment: 'p1', limit: 200, offset: 0 }),
    )
  })

  it('lê ano/status da URL e filtra no cliente, sem pedir só o recorte à API', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render('/parceiros/p1/financeiro?ano=2025&status=PAID')
    await screen.findByText('11/2025')
    expect(screen.queryByText('09/2026')).toBeNull()
    expect(screen.queryByText('08/2026')).toBeNull()
    expect(listStatements).toHaveBeenCalledWith(expect.objectContaining({ establishment: 'p1' }))
    expect(listStatements).not.toHaveBeenCalledWith(
      expect.objectContaining({ periodFrom: expect.anything() }),
    )
  })

  it('NF mostra Sim/Não', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[0], ALL[1]]))
    render()
    await screen.findByText('09/2026')
    const [sep, nov] = screen.getAllByRole('row').slice(1)
    expect(within(sep).getByText('Não')).toBeTruthy()
    expect(within(nov).getByText('Sim')).toBeTruthy()
  })

  it('NF pela disponibilidade (PP-62): storage indisponível conta como NF, arquivo ausente não', async () => {
    vi.mocked(listStatements).mockResolvedValue(
      page([
        st({ id: 'u', period: '2026-07', attachment: { key: 'k', status: 'UNAVAILABLE' } }),
        st({ id: 'x', period: '2026-06', attachment: { key: 'k', status: 'ABSENT' } }),
        // `hasAttachment` da lista prevalece quando vem.
        st({ id: 'h', period: '2026-05', hasAttachment: true }),
      ]),
    )
    render()
    await screen.findByText('07/2026')
    const [unavailable, absent, flagged] = screen.getAllByRole('row').slice(1)
    expect(within(unavailable).getByText('Sim')).toBeTruthy()
    expect(within(absent).getByText('Não')).toBeTruthy()
    expect(within(flagged).getByText('Sim')).toBeTruthy()
  })

  it('não restaura filtros de outra visita: a lista embutida não persiste na sessão', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    const first = render('/parceiros/p1/financeiro?status=PAID')
    await screen.findByText('11/2025')
    first.unmount()

    render('/parceiros/p1/financeiro')
    // Sem query, a lista volta inteira — nada de `status=PAID` restaurado.
    expect(await screen.findByText('09/2026')).toBeInTheDocument()
    expect(screen.getByTestId('search').textContent).toBe('')
  })

  it('com canReviewStatements, a linha leva para a página do extrato (PP-428 parte D)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    render('/parceiros/p1/financeiro', ['canManageMasterData', 'canReviewStatements'])
    await screen.findByText('09/2026')
    const link = screen.getByRole('link', { name: /09\/2026/ })
    expect(link).toHaveAttribute('href', '/financeiro/extratos/p1/2026-09?extrato=b')
  })

  it('sem canReviewStatements, a linha não é clicável', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    render()
    await screen.findByText('09/2026')
    expect(screen.queryByRole('link', { name: /09\/2026/ })).toBeNull()
  })

  it('403 mostra a mensagem de bloco sem permissão', async () => {
    vi.mocked(listStatements).mockRejectedValue(new ApiError({ message: 'x', status: 403 }))
    render()
    expect(await screen.findByText('Sem permissão para ver este bloco.')).toBeTruthy()
  })

  it('erro genérico mostra a mensagem da tabela e tenta de novo', async () => {
    vi.mocked(listStatements).mockRejectedValueOnce(new ApiError({ message: 'x', status: 500 }))
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render()
    expect(await screen.findByText('Não foi possível carregar a lista.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await screen.findByText('09/2026')
  })

  it('vazio mostra a mensagem', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    render()
    expect(await screen.findByText('Nenhum extrato encontrado.')).toBeTruthy()
  })

  it('ano inválido na URL é ignorado', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render('/parceiros/p1/financeiro?ano=abc')
    await screen.findByText('09/2026')
    for (const [args] of vi.mocked(listStatements).mock.calls) {
      expect(args).not.toHaveProperty('periodFrom')
    }
  })

  it('status inválido na URL é ignorado', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render('/parceiros/p1/financeiro?status=FOO')
    await screen.findByText('09/2026')
    for (const [args] of vi.mocked(listStatements).mock.calls) {
      expect(args).not.toHaveProperty('status')
    }
  })

  it('carrega todas as páginas (230 extratos em 2 chamadas) e pagina no cliente', async () => {
    const many = Array.from({ length: 230 }, (_, i) =>
      st({
        id: `m${i}`,
        period: `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
      }),
    )
    vi.mocked(listStatements).mockImplementation(async (p) => ({
      items: many.slice(p?.offset ?? 0, (p?.offset ?? 0) + (p?.limit ?? 0)),
      total: 230,
      limit: p?.limit ?? 0,
      offset: p?.offset ?? 0,
    }))
    render('/parceiros/p1/financeiro?limit=50&page=5')
    await screen.findAllByRole('row')
    await waitFor(() => expect(vi.mocked(listStatements).mock.calls.length).toBe(2))
    expect(vi.mocked(listStatements).mock.calls.map(([p]) => p?.offset)).toEqual([0, 200])
    // desc: ordem inversa; a página 5 (limit 50) tem os 30 mais antigos
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(31))
    expect(screen.queryByText(/Mostrando os/)).toBeNull()
  })

  it('teto de 1000: carrega 1000 e avisa', async () => {
    vi.mocked(listStatements).mockImplementation(async (p) => ({
      items: Array.from({ length: p?.limit ?? 0 }, (_, i) =>
        st({ id: `x${(p?.offset ?? 0) + i}` }),
      ),
      total: 1500,
      limit: p?.limit ?? 0,
      offset: p?.offset ?? 0,
    }))
    render()
    expect(await screen.findByText('Mostrando os 1000 de 1500 extratos.')).toBeTruthy()
    expect(vi.mocked(listStatements).mock.calls.map(([p]) => p?.offset)).toEqual([
      0, 200, 400, 600, 800,
    ])
  })

  it('seletor de colunas: "Período" é essencial (PP-468)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(ALL))
    render()
    await screen.findByText('09/2026')
    fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
    const periodo = await screen.findByRole('checkbox', { name: 'Período' })
    expect(periodo).toBeChecked()
    expect(periodo).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Status' })).not.toBeDisabled()
  })

  // PP-469 (Task 9): `period` é `cardRole: 'title'`, `status` e `total` são
  // `'highlight'` — esta lista não tem coluna de ações distinta da linha (o
  // clique no próprio período já leva ao extrato, quando `canReviewStatements`).
  describe('modo cards (PP-469)', () => {
    afterEach(() => {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    })

    it('cartão mostra o período como título e status/total em destaque', async () => {
      // `mockReturnValue` persistente (não `Once`): o `DataTable` re-renderiza
      // conforme a consulta sai de pending, e uma 2ª chamada a
      // `useListPreferences` cairia no mock padrão 'table' do topo do arquivo.
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'cards',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
      vi.mocked(listStatements).mockResolvedValue(page(ALL))
      render()
      expect(await screen.findByText('09/2026')).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('Em Análise')).toBeInTheDocument()
      expect(screen.getAllByText(/1\.234,56/).length).toBeGreaterThan(0)
    })
  })

  // PP-470 (Task 6): "Exceções" (contagem secundária, normalmente zero) e
  // "Data do status" (timestamp secundário ao próprio status) somem primeiro
  // em telas estreitas — mesma coluna/reasoning da fila de Financeiro.
  describe('priority responsiva (PP-470)', () => {
    it('colunas "Exceções" e "Data do status" têm priority low (somem até md, só aparecem em lg+)', async () => {
      vi.mocked(listStatements).mockResolvedValue(page(ALL))
      render()
      await screen.findByText('09/2026')
      expect(screen.getByRole('columnheader', { name: 'Exceções' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
      expect(screen.getByRole('columnheader', { name: 'Data do status' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
    })
  })
})

describe('PartnerFinancialTab — extratos por sala (PP-198)', () => {
  const GAV = { id: 'co-1', name: 'GAV SPE Gramado', acronym: 'GAV', document: '11222333000181' }
  const BILLED = { companyId: 'co-1', name: 'GAV SPE Gramado', cnpj: '11222333000181' }
  const SETEMBRO = [
    st({
      id: 'noite',
      salesUnit: { id: 'u-noite', name: 'GRAMADO - NOITE' },
      company: GAV,
      billedTo: BILLED,
      totalDueCents: 20000,
      hasAttachment: true,
    }),
    st({
      id: 'dia',
      salesUnit: { id: 'u-dia', name: 'GRAMADO - DIA' },
      company: GAV,
      billedTo: BILLED,
      totalDueCents: 10000,
      hasAttachment: false,
    }),
    st({ id: 'sem', salesUnit: null, company: GAV, billedTo: BILLED, totalDueCents: 5000 }),
  ]
  const AGOSTO = st({
    id: 'ago',
    period: '2026-08',
    salesUnit: { id: 'u-dia', name: 'GRAMADO - DIA' },
    company: GAV,
    billedTo: BILLED,
    totalDueCents: 7000,
  })

  function slots(name: string): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>(`[data-slot="${name}"]`))
  }

  it('o mês com vários extratos vira um grupo com o total do parceiro e uma linha por sala', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([...SETEMBRO, AGOSTO]))
    render()
    await screen.findByText('Este parceiro tem 3 extratos neste mês, um por sala')

    const body = screen
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.textContent ?? '')
    expect(body).toHaveLength(5)
    expect(body[0]).toContain('09/2026')
    expect(body[0]).toMatch(/350,00/)
    // Na ordem das salas, o extrato sem sala por último.
    expect(body[1]).toContain('GRAMADO - DIA')
    expect(body[1]).toContain('GAV · CNPJ 11.222.333/0001-81')
    expect(body[1]).toMatch(/100,00/)
    expect(body[1]).toContain('Não')
    expect(body[2]).toContain('GRAMADO - NOITE')
    expect(body[2]).toContain('Sim')
    expect(body[3]).toContain('Sem sala')
    // O mês com um extrato só fica como sempre: sem cabeçalho de grupo.
    expect(body[4]).toContain('08/2026')
    expect(body[4]).toContain('GRAMADO - DIA')
    expect(slots('month-total')).toHaveLength(1)
    expect(slots('month-group-note')).toHaveLength(1)
  })

  it('cada extrato do grupo tem o próprio link, com a sala no nome; a linha do mês não abre nada', async () => {
    vi.mocked(listStatements).mockResolvedValue(page(SETEMBRO))
    render('/parceiros/p1/financeiro', ['canManageMasterData', 'canReviewStatements'])
    await screen.findByText('Este parceiro tem 3 extratos neste mês, um por sala')

    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual([
      '/financeiro/extratos/p1/2026-09?extrato=dia',
      '/financeiro/extratos/p1/2026-09?extrato=noite',
      '/financeiro/extratos/p1/2026-09?extrato=sem',
    ])
    // Três "09/2026" iguais não diriam qual é qual: a sala entra no nome acessível.
    expect(screen.getByRole('link', { name: '09/2026 — GRAMADO - NOITE' })).toHaveAttribute(
      'href',
      '/financeiro/extratos/p1/2026-09?extrato=noite',
    )
    expect(screen.getByRole('link', { name: '09/2026 — Sem sala' })).toBeInTheDocument()
  })

  it('a paginação é por mês: um mês nunca sai partido entre duas páginas', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([...SETEMBRO, AGOSTO]))
    render('/parceiros/p1/financeiro?limit=1&page=1')
    await screen.findByText('Este parceiro tem 3 extratos neste mês, um por sala')

    // O grupo inteiro de setembro (cabeçalho + 3 salas), e agosto fica para a página 2.
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(4)
    expect(screen.queryByText('08/2026')).toBeNull()
  })

  it('sem permissão monetária, nem o total do mês aparece', async () => {
    monetary = false
    vi.mocked(listStatements).mockResolvedValue(page(SETEMBRO))
    render()
    await screen.findByText('Este parceiro tem 3 extratos neste mês, um por sala')

    expect(slots('month-total')).toHaveLength(0)
    expect(screen.queryByText(/350,00/)).toBeNull()
  })
})
