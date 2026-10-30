import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { PartnerFinancialTab } from './PartnerFinancialTab'
import { ApiError } from '../../../lib/api/api-error'
import {
  getStatementDetail,
  listStatements,
  transitionStatement,
} from '../../statements/api/statements-api'
import type { StatementDetail, StatementListItem } from '../../statements/types/statement.types'

vi.mock('../../statements/api/statements-api', () => ({
  listStatements: vi.fn(),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
  transitionStatementsBatch: vi.fn(),
  attachStatementDocument: vi.fn(),
  removeStatementAttachment: vi.fn(),
}))
vi.mock('../../establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() =>
    Promise.resolve({ id: 'p1', name: 'LUGANO', invoicePaymentTermDays: 30 }),
  ),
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

function render(route = '/parceiros/p1/financeiro') {
  return renderWithProviders(
    <>
      <PartnerFinancialTab partnerId="p1" />
      <Probe />
    </>,
    {
      user: paganaUser({ permissions: ['canManageMasterData'] }),
      initialEntries: [route],
    },
  )
}

function detailMock() {
  vi.mocked(getStatementDetail).mockResolvedValue({
    ...ALL[1],
    consumedTotalCents: 1,
    exceptionsTotalCents: 0,
    attachment: null,
  } as StatementDetail)
}

afterEach(() => {
  vi.mocked(listStatements).mockReset()
  vi.mocked(getStatementDetail).mockReset()
  vi.mocked(transitionStatement).mockReset()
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

  it('oculta a coluna total sem permissão monetária', async () => {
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

  it('clicar na linha abre o popover, buscando o detalhe uma vez', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      ...ALL[1],
      consumedTotalCents: 1,
      exceptionsTotalCents: 0,
      attachment: null,
    } as StatementDetail)
    render()
    fireEvent.click(await screen.findByText('09/2026'))
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledTimes(1))
    expect(getStatementDetail).toHaveBeenCalledWith('b')
    await screen.findByText(/FAT-2026-09/)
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

  it('botão do período abre o popover uma única vez (sem disparo duplo com a linha)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    detailMock()
    render()
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir extrato 09/2026' }))
    await screen.findByText(/FAT-2026-09/)
    expect(getStatementDetail).toHaveBeenCalledTimes(1)
  })

  it('clicar em outra célula da linha também abre o popover', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    detailMock()
    render()
    await screen.findByText('09/2026')
    fireEvent.click(within(screen.getAllByRole('row')[1]).getByText('Em Análise'))
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledTimes(1))
  })

  it('teclado: foco no botão e Enter abre o popover', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    detailMock()
    render()
    const button = await screen.findByRole('button', { name: 'Abrir extrato 09/2026' })
    button.focus()
    await userEvent.keyboard('{Enter}')
    await screen.findByText(/FAT-2026-09/)
    expect(getStatementDetail).toHaveBeenCalledTimes(1)
  })

  it('o foco continua no botão do período depois de abrir e fechar o popover', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([ALL[1]]))
    detailMock()
    render()
    const button = await screen.findByRole('button', { name: 'Abrir extrato 09/2026' })
    button.focus()
    await userEvent.keyboard('{Enter}')
    await screen.findByText(/FAT-2026-09/)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByText(/FAT-2026-09/)).toBeNull())
    expect(document.activeElement).toBe(button)
    expect(button.isConnected).toBe(true)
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

  it('linha → popover → Confirmar Pagamento → modal: PATCH MARK_PAID e recarrega a lista', async () => {
    const approved = st({ id: 'b', period: '2026-09', status: 'APPROVED' })
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      ...approved,
      consumedTotalCents: 1,
      exceptionsTotalCents: 0,
      attachment: null,
    } as StatementDetail)
    vi.mocked(transitionStatement).mockResolvedValue({
      ...approved,
      status: 'PAID',
    } as unknown as StatementDetail)
    renderWithProviders(<PartnerFinancialTab partnerId="p1" />, {
      user: paganaUser({ permissions: ['canManageMasterData', 'canReviewStatements'] }),
      initialEntries: ['/parceiros/p1/financeiro'],
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Abrir extrato 09/2026' }))
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('b'))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar Pagamento' }))
    const heading = await screen.findByRole('heading', { name: 'Confirmar pagamento?' })
    const modal = heading.closest('div') as HTMLElement
    const callsBefore = vi.mocked(listStatements).mock.calls.length
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('b', {
        action: 'MARK_PAID',
        reason: undefined,
      }),
    )
    await waitFor(() =>
      expect(vi.mocked(listStatements).mock.calls.length).toBeGreaterThan(callsBefore),
    )
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Confirmar pagamento?' })).toBeNull(),
    )
  })
})
