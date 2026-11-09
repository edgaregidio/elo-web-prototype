import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryClient, paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { queryKeys } from '../lib/query/query-keys'
import { getEstablishment } from '../features/establishments/api/establishments-api'
import { listVouchers } from '../features/vouchers/api/vouchers-api'
import type { ListVouchersResult } from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { StatementDetailPage } from './StatementDetailPage'
import {
  exportStatement,
  getStatementDetail,
  listStatements,
  transitionStatement,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import type {
  StatementDetail,
  StatementListItem,
} from '../features/statements/types/statement.types'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'
import { listAudit } from '../features/audit/api/audit-api'

vi.mock('../features/audit/api/audit-api', () => ({ listAudit: vi.fn() }))

vi.mock('../features/statements/api/statements-api', () => ({
  listStatements: vi.fn(),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
  transitionStatementsBatch: vi.fn(),
  attachStatementDocument: vi.fn(),
  removeStatementAttachment: vi.fn(),
  exportStatement: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() => Promise.resolve({ id: 'est-1', name: 'LUGANO' })),
}))

vi.mock('../features/vouchers/api/vouchers-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/vouchers/api/vouchers-api')>()
  return { ...actual, listVouchers: vi.fn() }
})

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function st(over: Partial<StatementListItem>): StatementListItem {
  return {
    id: 's1',
    period: '2026-09',
    status: 'SUBMITTED',
    consumedCount: 3,
    exceptionsApprovedCount: 1,
    totalDueCents: 123456,
    statusChangedAt: '2026-09-15T12:00:00.000Z',
    ...over,
  }
}

function detail(over: Partial<StatementDetail> = {}): StatementDetail {
  return {
    ...st(over),
    consumedTotalCents: 123456,
    exceptionsTotalCents: 0,
    attachment: null,
    ...over,
  } as StatementDetail
}

const page = (items: StatementListItem[]) => ({ items, total: items.length, limit: 1, offset: 0 })

function render(status: StatementDetail['status'] = 'SUBMITTED') {
  vi.mocked(listStatements).mockResolvedValue(page([st({ status })]))
  vi.mocked(getStatementDetail).mockResolvedValue(detail({ status }))
  return renderWithProviders(
    <Routes>
      <Route
        path="/financeiro/extratos/:establishmentId/:period"
        element={<StatementDetailPage />}
      />
    </Routes>,
    {
      user: paganaUser({ permissions: ['canReviewStatements'] }),
      initialEntries: ['/financeiro/extratos/est-1/2026-09'],
    },
  )
}

beforeEach(() => {
  vi.mocked(listVouchers).mockResolvedValue({
    items: [],
    total: 0,
    limit: 50,
    offset: 0,
    totals: { count: 0, sumCents: 0, quantitativeCount: 0 },
  })
})

afterEach(() => {
  vi.mocked(listVouchers).mockReset()
  vi.mocked(listStatements).mockReset()
  vi.mocked(getStatementDetail).mockReset()
  vi.mocked(transitionStatement).mockReset()
  vi.mocked(transitionStatementsBatch).mockReset()
})

describe('StatementDetailPage', () => {
  it('resolve o id por (establishment, period) e mostra o detalhe', async () => {
    render('SUBMITTED')
    expect(await screen.findByText('LUGANO', { exact: false })).toBeInTheDocument()
    expect(listStatements).toHaveBeenCalledWith({
      establishment: 'est-1',
      period: '2026-09',
      limit: 50,
    })
    expect(getStatementDetail).toHaveBeenCalledWith('s1')
  })

  it('sem extrato nesta competência mostra a mensagem, sem chamar o detalhe', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([]))
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )
    expect(await screen.findByText('Sem movimento neste mês')).toBeInTheDocument()
    expect(getStatementDetail).not.toHaveBeenCalled()
    expect(listVouchers).not.toHaveBeenCalled()
  })

  it('a resposta de uma transição que volta depois da troca de mês fica no extrato dela', async () => {
    const user = userEvent.setup()
    let resolveTransition: (value: StatementDetail) => void = () => {}
    vi.mocked(transitionStatement).mockImplementation(
      () => new Promise<StatementDetail>((resolve) => (resolveTransition = resolve)),
    )
    vi.mocked(listStatements).mockImplementation(async (params) =>
      page([params?.period === '2026-08' ? st({ id: 's0', period: '2026-08' }) : st({})]),
    )
    vi.mocked(getStatementDetail).mockImplementation(async (id) =>
      id === 's0' ? detail({ id: 's0', period: '2026-08' }) : detail({}),
    )
    const queryClient = createTestQueryClient()
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
        queryClient,
      },
    )

    await screen.findByText('Extrato de Setembro')
    await user.click(screen.getByRole('button', { name: /iniciar análise/i }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Mês' }), '08')
    await screen.findByText('Extrato de Agosto')

    resolveTransition(detail({ status: 'IN_REVIEW' }))
    await waitFor(() =>
      expect(
        queryClient.getQueryData<StatementDetail>(queryKeys.statements.detail('s1'))?.status,
      ).toBe('IN_REVIEW'),
    )
    expect(
      queryClient.getQueryData<StatementDetail>(queryKeys.statements.detail('s0'))?.id,
    ).not.toBe('s1')
  })

  it('SUBMITTED: só "Iniciar análise"; clicar chama START_REVIEW', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockResolvedValue(detail({ status: 'IN_REVIEW' }))
    render('SUBMITTED')

    await screen.findByText('Extrato de Setembro')
    expect(screen.queryByRole('button', { name: /aprovar extrato/i })).toBeNull()
    await user.click(screen.getByRole('button', { name: /iniciar análise/i }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('s1', { action: 'START_REVIEW' }),
    )
    expect(notify.success).toHaveBeenCalledWith('Análise iniciada')
  })

  it('IN_REVIEW: Rejeitar exige motivo e chama REJECT', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockResolvedValue(detail({ status: 'REJECTED' }))
    render('IN_REVIEW')

    await screen.findByText('Extrato de Setembro')
    await user.click(screen.getByRole('button', { name: /rejeitar extrato/i }))
    const confirmar = screen.getByRole('button', { name: 'Rejeitar Fatura' })
    expect(confirmar).toBeDisabled()

    await user.type(screen.getByPlaceholderText(/reenvie o documento digitalizado/i), 'NF ilegível')
    expect(confirmar).toBeEnabled()
    await user.click(confirmar)

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('s1', {
        action: 'REJECT',
        reason: 'NF ilegível',
      }),
    )
  })

  it('IN_REVIEW: Aprovar abre a conferência de lote e chama a rota de lote com 1 id', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatementsBatch).mockResolvedValue({
      items: [{ statementId: 's1', outcome: 'APPLIED' }],
      applied: 1,
      refused: 0,
    })
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'IN_REVIEW' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ status: 'IN_REVIEW', attachment: { key: 'nf.pdf', status: 'PRESENT' } }),
    )
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )

    await screen.findByText('Extrato de Setembro')
    await user.click(screen.getByRole('button', { name: /aprovar extrato/i }))

    const dialog = await screen.findByRole('dialog', { name: /Aprovar extratos/i })
    await user.click(within(dialog).getByRole('switch', { name: /CNPJ faturado/ }))
    await user.click(within(dialog).getByRole('switch', { name: /valor de cada NF/ }))
    await user.type(within(dialog).getByLabelText('Sua senha'), 'segredo123')
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

    await waitFor(() => expect(transitionStatementsBatch).toHaveBeenCalled())
    expect(vi.mocked(transitionStatementsBatch).mock.calls[0][0]).toEqual({
      statementIds: ['s1'],
      action: 'APPROVE',
      password: 'segredo123',
    })
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Extrato aprovado'))
  })

  it('APPROVED: Confirmar pagamento chama MARK_PAID', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockResolvedValue(detail({ status: 'PAID' }))
    render('APPROVED')

    await screen.findByText('Extrato de Setembro')
    await user.click(screen.getByRole('button', { name: /confirmar pagamento/i }))
    const heading = await screen.findByRole('heading', { name: 'Confirmar pagamento?' })
    const modal = heading.closest('div') as HTMLElement
    await user.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('s1', { action: 'MARK_PAID' }),
    )
  })

  it('PAID: nenhuma ação de ciclo aparece', async () => {
    render('PAID')
    await screen.findByText('Extrato de Setembro')
    expect(screen.queryByRole('button', { name: /iniciar análise/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /aprovar extrato/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /confirmar pagamento/i })).toBeNull()
  })

  it('erro de leitura mostra a mensagem e "Tentar novamente"', async () => {
    vi.mocked(listStatements).mockRejectedValueOnce(new ApiError({ message: 'x', status: 500 }))
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'SUBMITTED' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(detail({ status: 'SUBMITTED' }))
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )

    expect(await screen.findByText('Não foi possível carregar o extrato.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await screen.findByText('Extrato de Setembro')
  })
})

describe('StatementDetailPage — referência quantitativa (PP-25)', () => {
  it('"Brindes consumidos" leva "+ Q quantitativos" à parte, como o Fechamento e o Financeiro', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'SUBMITTED' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ status: 'SUBMITTED', quantitativeCount: 3 }),
    )
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )
    const card = (await screen.findByText('Brindes consumidos')).parentElement!
    expect(card).toHaveTextContent('+ 3 quantitativos')
  })
})

// Sync T27: a release (PP-428 parte D, decisão D1) tirou as ações de extrato
// da página do parceiro (`use-statement-flow`) e as pôs aqui; a main corrigiu
// justamente aquelas ações (PP-471: limite e normalização do motivo; PP-22:
// aprovação unitária sem "demais" e resposta sem item). Os parâmetros novos
// dos helpers são opcionais, então sem estes testes o port não ter acontecido
// passaria calado.
describe('StatementDetailPage — correções da main portadas (PP-471, PP-22)', () => {
  async function openRejectModal() {
    render('IN_REVIEW')
    await screen.findByText('Extrato de Setembro')
    await userEvent.setup().click(screen.getByRole('button', { name: /rejeitar extrato/i }))
    const heading = await screen.findByRole('heading', { name: 'Rejeitar Fatura?' })
    return heading.closest('div') as HTMLElement
  }

  async function openApproveDialog(user: ReturnType<typeof userEvent.setup>) {
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'IN_REVIEW' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ status: 'IN_REVIEW', attachment: { key: 'nf.pdf', status: 'PRESENT' } }),
    )
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )
    await screen.findByText('Extrato de Setembro')
    await user.click(screen.getByRole('button', { name: /aprovar extrato/i }))
    const dialog = await screen.findByRole('dialog', { name: /Aprovar extratos/i })
    await user.click(within(dialog).getByRole('switch', { name: /CNPJ faturado/ }))
    await user.click(within(dialog).getByRole('switch', { name: /valor de cada NF/ }))
    await user.type(within(dialog).getByLabelText('Sua senha'), 'segredo123')
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))
    return dialog
  }

  afterEach(() => {
    vi.mocked(notify.success).mockClear()
    vi.mocked(notify.error).mockClear()
  })

  it('PP-471: o 400 de um motivo recusado fala do limite de 1000 caracteres, e o modal fica', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 400', status: 400 }),
    )
    const modal = await openRejectModal()

    await user.type(within(modal).getByLabelText(/motivo da rejeição/i), 'NF ilegível')
    await user.click(within(modal).getByRole('button', { name: 'Rejeitar Fatura' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    const [, description] = vi.mocked(notify.error).mock.calls[0]
    expect(description).toMatch(/no máximo 1000 caracteres/)
    expect(screen.getByRole('heading', { name: 'Rejeitar Fatura?' })).toBeInTheDocument()
  })

  it('PP-471: o motivo sai sem os espaços das pontas, e só espaços não habilitam a rejeição', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockResolvedValue(detail({ status: 'REJECTED' }))
    const modal = await openRejectModal()

    const confirm = within(modal).getByRole('button', { name: 'Rejeitar Fatura' })
    const field = within(modal).getByLabelText(/motivo da rejeição/i)
    await user.type(field, '   ')
    expect(confirm).toBeDisabled()
    await user.type(field, 'NF ilegível  ')
    await user.click(confirm)

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('s1', {
        action: 'REJECT',
        reason: 'NF ilegível',
      }),
    )
  })

  it('PP-22: um 500 do item não fala de "demais" — o pedido só levou este extrato', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatementsBatch).mockResolvedValue({
      items: [{ statementId: 's1', outcome: 'REFUSED', status: 500 }],
      applied: 0,
      refused: 1,
    })
    await openApproveDialog(user)

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Extrato não aprovado')
    expect(description).toBe('Falha inesperada ao mover este extrato.')
    expect(description).not.toMatch(/demais/)
  })

  it('PP-22: uma resposta sem o item do extrato não é anunciada como aprovação', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatementsBatch).mockResolvedValue({ items: [], applied: 0, refused: 0 })
    await openApproveDialog(user)

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(vi.mocked(notify.error).mock.calls[0][0]).toBe('Extrato não aprovado')
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('PP-22/PP-104 AC7: o 400 da requisição não fala de seleção nem de lista', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatementsBatch).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 400', status: 400 }),
    )
    await openApproveDialog(user)

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Nenhum extrato foi movido')
    expect(description).toBe(
      'O pedido não foi aceito. Recarregue a página do extrato e tente de novo.',
    )
    expect(description).not.toMatch(/lista|seleção/)
  })
})

// PP-59: a tabela de vouchers do mês, o seletor de período e a conferência do
// rodapé, portados da StatementPage do #108 para a página da release.
const MONETARY_CATALOG = [
  {
    name: 'canReviewStatements',
    scope: 'gav',
    channel: 'web',
    exposesMonetaryTotals: true,
    description: '',
  },
] as never

function voucher(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: 'v-1',
    code: 'ABC123',
    status: 'CONSUMED',
    valueSnapshotCents: 40000,
    issuedAt: '2026-07-20T12:00:00.000Z',
    expiresAt: '2026-12-31T12:00:00.000Z',
    consumedAt: '2026-08-10T15:00:00.000Z',
    beneficiary: { id: 'b-1', name: 'Ana e Beto' } as Voucher['beneficiary'],
    beneficiaryKind: 'COUPLE',
    benefit: { id: 'bf-1', name: 'Jantar' },
    ...overrides,
  }
}

function vouchersPage(
  items: Voucher[],
  totals: ListVouchersResult['totals'],
  total = items.length,
): ListVouchersResult {
  return { items, total, limit: 50, offset: 0, totals }
}

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

function renderMonth(opts: {
  url?: string
  monetary?: boolean
  stmt?: Partial<StatementDetail>
  statements?: StatementListItem[]
}) {
  const stmt = detail({
    period: '2026-08',
    status: 'IN_REVIEW',
    consumedTotalCents: 120000,
    exceptionsTotalCents: 30000,
    totalDueCents: 150000,
    ...opts.stmt,
  })
  vi.mocked(listStatements).mockResolvedValue(
    page(opts.statements ?? [st({ period: '2026-08', status: stmt.status })]),
  )
  vi.mocked(getStatementDetail).mockResolvedValue(stmt)
  return renderWithProviders(
    <>
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>
      <LocationProbe />
    </>,
    {
      user: paganaUser({ permissions: ['canReviewStatements'] }),
      initialEntries: [opts.url ?? '/financeiro/extratos/est-1/2026-08'],
      ...(opts.monetary ? { permissionsCatalog: MONETARY_CATALOG } : {}),
    },
  )
}

function lastVoucherQuery() {
  return vi.mocked(listVouchers).mock.calls.at(-1)?.[0]
}

describe('StatementDetailPage — vouchers do mês (PP-59)', () => {
  it('lista com as colunas do extrato do parceiro e o valor por último', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 3, sumCents: 120000, quantitativeCount: 0 }, 3),
    )
    renderMonth({ monetary: true })

    const table = await screen.findByRole('table')
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Código', 'Emissão', 'Uso', 'Beneficiário', 'Tipo', 'Benefício', 'Valor'])
    expect(await within(table).findByText('ABC123')).toBeInTheDocument()
    expect(within(table).getByText('Casal')).toBeInTheDocument()
    expect(within(table).getByText('Jantar')).toBeInTheDocument()
  })

  it('consulta os CONSUMIDOS do parceiro e do mês da rota, ordenados por uso, com totais', async () => {
    renderMonth({})

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(lastVoucherQuery()).toMatchObject({
      establishment: 'est-1',
      period: '2026-08',
      status: 'CONSUMED',
      withTotals: true,
      sort: 'consumedAt',
      limit: 50,
      offset: 0,
    })
  })

  it('a query string nunca sobrescreve parceiro, mês, status ou ordem da rota', async () => {
    renderMonth({
      url: '/financeiro/extratos/est-1/2026-08?establishment=outro&period=2020-01&status=ISSUED&sort=code',
    })

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(lastVoucherQuery()).toMatchObject({
      establishment: 'est-1',
      period: '2026-08',
      status: 'CONSUMED',
      sort: 'consumedAt',
    })
  })

  it('pagina pelo servidor: a segunda página pede offset 50', async () => {
    renderMonth({ url: '/financeiro/extratos/est-1/2026-08?page=2' })

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(lastVoucherQuery()).toMatchObject({ limit: 50, offset: 50 })
  })

  it('o rodapé mostra contagem e soma do mês vindas da API', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 3, sumCents: 120000, quantitativeCount: 0 }, 3),
    )
    renderMonth({ monetary: true })

    expect(await screen.findByText('Total do mês (3 vouchers)')).toBeInTheDocument()
    const footer = screen.getByText('Total do mês (3 vouchers)').parentElement as HTMLElement
    expect(footer).toHaveTextContent(/1\.200,00/)
  })

  it('a busca é repassada ao servidor e vira "Total da busca"', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 1, sumCents: 40000, quantitativeCount: 0 }, 1),
    )
    renderMonth({ url: '/financeiro/extratos/est-1/2026-08?q=ABC', monetary: true })

    expect(await screen.findByText('Total da busca (1 voucher)')).toBeInTheDocument()
    expect(lastVoucherQuery()).toMatchObject({ search: 'ABC' })
  })

  it('não restaura a busca de uma visita anterior: a lista do detalhe não persiste estado', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 1, sumCents: 40000, quantitativeCount: 0 }, 1),
    )
    renderMonth({ url: '/financeiro/extratos/est-1/2026-08?q=ABC' })

    await waitFor(() => expect(lastVoucherQuery()).toMatchObject({ search: 'ABC' }))
    const persisted = Object.keys(window.sessionStorage).filter((key) =>
      key.includes('/financeiro/extratos/est-1/2026-08'),
    )
    expect(persisted).toEqual([])
  })

  it('sem canViewMonetaryTotals não mostra valor: sem coluna, subtotal, soma nem decomposição', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 3, sumCents: 120000, quantitativeCount: 0 }, 3),
    )
    const { container } = renderMonth({})

    await screen.findByText('Total do mês (3 vouchers)')
    const table = screen.getByRole('table')
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).not.toContain('Valor')
    expect(container.textContent).not.toContain('R$')
    expect(screen.queryByText('Total devido')).not.toBeInTheDocument()
  })
})

describe('StatementDetailPage — cabeçalho e conferência (PP-59)', () => {
  it('decompõe o total devido em consumo + exceções aprovadas', async () => {
    renderMonth({ monetary: true })

    expect(await screen.findByText('Total devido')).toBeInTheDocument()
    expect(screen.getByText('Total devido').nextSibling).toHaveTextContent(/1\.500,00/)
    expect(screen.getByText('Consumo').nextSibling).toHaveTextContent(/1\.200,00/)
    expect(screen.getByText('Exceções aprovadas').nextSibling).toHaveTextContent(/300,00/)
  })

  it('avisa que os números são parciais num mês ainda aberto, e só nele', async () => {
    renderMonth({ stmt: { status: 'OPEN' } })
    expect(await screen.findByText(/os números abaixo são parciais/)).toBeInTheDocument()
  })

  it('num extrato fechado não mostra o aviso de parcial', async () => {
    renderMonth({})
    await screen.findByText('Extrato de Agosto')
    expect(screen.queryByText(/parciais/)).not.toBeInTheDocument()
  })

  it('sem aviso quando a soma dos vouchers é igual à parcela de consumo (com exceção no total devido)', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 3, sumCents: 120000, quantitativeCount: 0 }, 3),
    )
    renderMonth({ monetary: true })

    await screen.findByText('Total do mês (3 vouchers)')
    // O total devido (1.500,00) é maior que a soma por causa da exceção: não é divergência.
    expect(screen.queryByText(/difere da parcela de consumo/)).not.toBeInTheDocument()
  })

  it('declara a divergência, com os dois valores, quando a soma difere do consumo', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 3, sumCents: 110000, quantitativeCount: 0 }, 3),
    )
    renderMonth({ monetary: true })

    const aviso = await screen.findByText(/difere da parcela de consumo/)
    expect(aviso).toHaveTextContent(/1\.100,00/)
    expect(aviso).toHaveTextContent(/1\.200,00/)
  })

  it('num mês ainda aberto a parcela não está congelada: sem aviso de divergência', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 3, sumCents: 110000, quantitativeCount: 0 }, 3),
    )
    renderMonth({ stmt: { status: 'OPEN' }, monetary: true })

    await screen.findByText('Total do mês (3 vouchers)')
    expect(screen.queryByText(/difere da parcela de consumo/)).not.toBeInTheDocument()
  })

  it('com busca aplicada a comparação não vale e o aviso não aparece', async () => {
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 1, sumCents: 40000, quantitativeCount: 0 }, 1),
    )
    renderMonth({ url: '/financeiro/extratos/est-1/2026-08?q=ABC', monetary: true })

    await screen.findByText('Total da busca (1 voucher)')
    expect(screen.queryByText(/difere da parcela de consumo/)).not.toBeInTheDocument()
  })
})

describe('StatementDetailPage — seletor de período e mês vazio (PP-59)', () => {
  it('trocar o mês navega para o mesmo parceiro no novo período e refaz a consulta', async () => {
    renderMonth({})

    await screen.findByText('Extrato de Agosto')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mês' }), '07')

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/financeiro/extratos/est-1/2026-07',
      ),
    )
    await waitFor(() =>
      expect(listStatements).toHaveBeenLastCalledWith({
        establishment: 'est-1',
        period: '2026-07',
        limit: 50,
      }),
    )
  })

  it('trocar o mês zera página e busca: a URL nova não leva a query string do mês anterior', async () => {
    renderMonth({ url: '/financeiro/extratos/est-1/2026-08?page=3&q=ABC' })

    await screen.findByText('Extrato de Agosto')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mês' }), '07')

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe('/financeiro/extratos/est-1/2026-07'),
    )
  })

  it('"Tentar novamente" após erro do parceiro não pede o detalhe de um extrato que não há', async () => {
    vi.mocked(getEstablishment).mockClear()
    vi.mocked(getEstablishment).mockRejectedValueOnce(new ApiError({ message: 'x', status: 404 }))
    renderMonth({ statements: [], url: '/financeiro/extratos/nao-existe/2026-08' })

    await userEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(getEstablishment).toHaveBeenCalledTimes(2))
    expect(getStatementDetail).not.toHaveBeenCalled()
  })

  it('enquanto o parceiro não resolve, não afirma "sem movimento" (nem em período inválido)', async () => {
    vi.mocked(getEstablishment).mockImplementationOnce(() => new Promise(() => {}))
    renderMonth({ url: '/financeiro/extratos/est-1/2999-01' })

    expect(await screen.findByRole('combobox', { name: 'Mês' })).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText('Sem movimento neste mês')).not.toBeInTheDocument()
  })

  it('uma busca ainda no debounce não atravessa para o mês escolhido', async () => {
    const user = userEvent.setup()
    renderMonth({})

    await screen.findByText('Extrato de Agosto')
    await user.type(screen.getByPlaceholderText(/Pesquisar por código/), 'ABC')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Mês' }), '07')

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe('/financeiro/extratos/est-1/2026-07'),
    )
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(screen.getByTestId('location').textContent).toBe('/financeiro/extratos/est-1/2026-07')
  })

  it('um refetch do parceiro que falha com o parceiro já carregado não derruba a página', async () => {
    const queryClient = createTestQueryClient()
    vi.mocked(listStatements).mockResolvedValue(
      page([st({ period: '2026-08', status: 'IN_REVIEW' })]),
    )
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ period: '2026-08', status: 'IN_REVIEW' }),
    )
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-08'],
        queryClient,
      },
    )
    await screen.findByText('Extrato de Agosto')

    vi.mocked(getEstablishment).mockRejectedValueOnce(new ApiError({ message: 'x', status: 503 }))
    await queryClient.refetchQueries({ queryKey: queryKeys.establishments.detail('est-1') })
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.establishments.detail('est-1'))?.status).toBe(
        'error',
      ),
    )
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Extrato de Agosto')).toBeInTheDocument()
  })

  it('refetch de fundo do extrato e dos vouchers que falha mantém página e linhas', async () => {
    const queryClient = createTestQueryClient()
    vi.mocked(listStatements).mockResolvedValue(
      page([st({ period: '2026-08', status: 'IN_REVIEW' })]),
    )
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ period: '2026-08', status: 'IN_REVIEW' }),
    )
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 1, sumCents: 40000, quantitativeCount: 0 }, 1),
    )
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-08'],
        queryClient,
      },
    )
    expect(await screen.findByText('ABC123')).toBeInTheDocument()

    const fail = new ApiError({ message: 'x', status: 503 })
    vi.mocked(listStatements).mockRejectedValueOnce(fail)
    vi.mocked(getStatementDetail).mockRejectedValueOnce(fail)
    vi.mocked(listVouchers).mockRejectedValueOnce(fail)
    await queryClient.refetchQueries()
    await waitFor(() =>
      expect(
        queryClient
          .getQueryCache()
          .findAll()
          .some((q) => q.state.status === 'error'),
      ).toBe(true),
    )
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('ABC123')).toBeInTheDocument()
    expect(
      screen.queryByText('Não foi possível carregar os vouchers do mês.'),
    ).not.toBeInTheDocument()
  })

  it('mês sem extrato mostra "Sem movimento" com o seletor, sem buscar vouchers', async () => {
    renderMonth({ statements: [] })

    expect(await screen.findByText('Sem movimento neste mês')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Mês' })).toBeInTheDocument()
    expect(getStatementDetail).not.toHaveBeenCalled()
    expect(listVouchers).not.toHaveBeenCalled()
  })

  it.each(['2026-13', 'agosto', '2024-12', '2999-01'])(
    'período inválido ou fora do intervalo (%s) vira estado vazio, sem consultar a API',
    async (period) => {
      renderMonth({ url: `/financeiro/extratos/est-1/${period}` })

      expect(await screen.findByText('Sem movimento neste mês')).toBeInTheDocument()
      expect(listStatements).not.toHaveBeenCalled()
      expect(listVouchers).not.toHaveBeenCalled()
    },
  )

  it.each([
    [404, 'Parceiro não encontrado.'],
    [403, 'Seu perfil não tem acesso a este parceiro.'],
  ])(
    'um parceiro que a API recusa (%s) é erro de carga, nunca "sem movimento"',
    async (status, message) => {
      vi.mocked(getEstablishment).mockRejectedValueOnce(
        new ApiError({ message: `A API respondeu com status ${status}`, status }),
      )
      renderMonth({ statements: [], url: '/financeiro/extratos/nao-existe/2026-08' })

      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.queryByText('Sem movimento neste mês')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    },
  )
})

// PP-104 AC7: duas pessoas agindo no mesmo extrato. Quem chega depois leva o
// 409 e a página tem de dizer isso, sem falar de uma "lista" que não existe
// aqui, e refazer a leitura para os botões voltarem a refletir o status real.
describe('StatementDetailPage — conflito de status 409 (PP-104 AC7)', () => {
  afterEach(() => {
    vi.mocked(notify.success).mockClear()
    vi.mocked(notify.error).mockClear()
  })

  it('REJECT recusado com 409: avisa o status atual e refaz a leitura do extrato', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        code: 'STATEMENT_ILLEGAL_TRANSITION',
        serverMessage: 'Cannot REJECT from APPROVED',
      }),
    )
    render('IN_REVIEW')

    await screen.findByText('Extrato de Setembro')
    expect(getStatementDetail).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: /rejeitar extrato/i }))
    await user.type(screen.getByLabelText(/motivo da rejeição/i), 'NF ilegível')
    await user.click(screen.getByRole('button', { name: 'Rejeitar Fatura' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Movimento não permitido')
    expect(description).toContain('Cannot REJECT from APPROVED')
    // A página relê o extrato e o modal fecha: o operador volta ao status real.
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Rejeitar Fatura?' })).not.toBeInTheDocument(),
    )
  })

  it('APPROVE com item recusado por 409: fala do extrato, não da lista, e refaz a leitura', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatementsBatch).mockResolvedValue({
      items: [{ statementId: 's1', outcome: 'REFUSED', code: 'STATEMENT_ILLEGAL_TRANSITION' }],
      applied: 0,
      refused: 1,
    })
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'IN_REVIEW' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ status: 'IN_REVIEW', attachment: { key: 'nf.pdf', status: 'PRESENT' } }),
    )
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )

    await screen.findByText('Extrato de Setembro')
    await user.click(screen.getByRole('button', { name: /aprovar extrato/i }))
    const dialog = await screen.findByRole('dialog', { name: /Aprovar extratos/i })
    await user.click(within(dialog).getByRole('switch', { name: /CNPJ faturado/ }))
    await user.click(within(dialog).getByRole('switch', { name: /valor de cada NF/ }))
    await user.type(within(dialog).getByLabelText('Sua senha'), 'segredo123')
    await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Extrato não aprovado')
    expect(description).toMatch(/outra pessoa/)
    expect(description).not.toMatch(/lista/)
    expect(notify.success).not.toHaveBeenCalled()
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledTimes(2))
  })
})

describe('StatementDetailPage — histórico de auditoria (PP-108)', () => {
  beforeEach(() => vi.mocked(listAudit).mockReset())

  function renderAs(permissions: string[]) {
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'IN_REVIEW' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(detail({ status: 'IN_REVIEW' }))
    vi.mocked(listAudit).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    return renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: permissions as never }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )
  }

  it('canViewAudit: histórico depois de "Vouchers do mês", Statement + MonthlyStatement numa consulta', async () => {
    renderAs(['canReviewStatements', 'canViewAudit'])
    const heading = await screen.findByText('Histórico de auditoria')
    const vouchers = screen.getByText('Vouchers do mês')
    expect(
      vouchers.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // A aprovação com senha é gravada sob MonthlyStatement (mesmo entityId):
    // só com as duas entidades a timeline mostra a confirmação.
    await waitFor(() =>
      expect(vi.mocked(listAudit)).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: ['Statement', 'MonthlyStatement'],
          entityId: 's1',
        }),
      ),
    )
    expect(vi.mocked(listAudit)).toHaveBeenCalledTimes(1)
  })

  it('uma transição relê o histórico (a transição grava na auditoria)', async () => {
    const user = userEvent.setup()
    vi.mocked(listStatements).mockResolvedValue(page([st({ status: 'SUBMITTED' })]))
    vi.mocked(getStatementDetail).mockResolvedValue(detail({ status: 'SUBMITTED' }))
    vi.mocked(transitionStatement).mockResolvedValue(detail({ status: 'IN_REVIEW' }))
    vi.mocked(listAudit).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: ['canReviewStatements', 'canViewAudit'] }),
        initialEntries: ['/financeiro/extratos/est-1/2026-09'],
      },
    )

    await screen.findByText('Histórico de auditoria')
    await waitFor(() => expect(vi.mocked(listAudit)).toHaveBeenCalledTimes(1))
    await user.click(await screen.findByRole('button', { name: /iniciar análise/i }))
    await waitFor(() => expect(vi.mocked(listAudit)).toHaveBeenCalledTimes(2))
  })

  it('sem canViewAudit: nem a seção nem a chamada', async () => {
    renderAs(['canReviewStatements'])
    await screen.findByText('Vouchers do mês')
    expect(screen.queryByText('Histórico de auditoria')).not.toBeInTheDocument()
    expect(vi.mocked(listAudit)).not.toHaveBeenCalled()
  })
})

// PP-283: baixar o extrato em PDF e Excel.
describe('StatementDetailPage — baixar extrato (PP-283)', () => {
  function renderExport(opts: {
    permissions?: string[]
    status?: StatementDetail['status']
    empty?: boolean
  }) {
    const status = opts.status ?? 'SUBMITTED'
    vi.mocked(listStatements).mockResolvedValue(
      page(opts.empty ? [] : [st({ id: 's-777', period: '2026-08', status })]),
    )
    vi.mocked(getStatementDetail).mockResolvedValue(
      detail({ id: 's-777', period: '2026-08', status }),
    )
    vi.mocked(listAudit).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
    return renderWithProviders(
      <Routes>
        <Route
          path="/financeiro/extratos/:establishmentId/:period"
          element={<StatementDetailPage />}
        />
      </Routes>,
      {
        user: paganaUser({ permissions: (opts.permissions ?? ['canReviewStatements']) as never }),
        initialEntries: ['/financeiro/extratos/est-1/2026-08'],
      },
    )
  }

  beforeEach(() => {
    vi.mocked(exportStatement).mockReset()
    vi.mocked(notify.success).mockClear()
    vi.mocked(notify.error).mockClear()
  })

  it('com canReviewStatements mostra os dois botões e baixa com o MESMO id do detalhe e o nome de fallback', async () => {
    const user = userEvent.setup()
    vi.mocked(exportStatement).mockResolvedValue(undefined)
    renderExport({})

    await user.click(await screen.findByRole('button', { name: 'Baixar PDF' }))
    await waitFor(() =>
      expect(exportStatement).toHaveBeenCalledWith('s-777', 'pdf', 'extrato-lugano-2026-08.pdf'),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Download concluído', 'Extrato em PDF gerado.'),
    )
    await user.click(screen.getByRole('button', { name: 'Baixar Excel' }))
    await waitFor(() =>
      expect(exportStatement).toHaveBeenLastCalledWith(
        's-777',
        'xlsx',
        'extrato-lugano-2026-08.xlsx',
      ),
    )
    // O id é o que alimenta o cabeçalho e o rodapé (AC2).
    expect(getStatementDetail).toHaveBeenCalledWith('s-777')
  })

  it('duas ativações no mesmo quadro disparam um pedido só', async () => {
    vi.mocked(exportStatement).mockImplementation(() => new Promise(() => {}))
    renderExport({})

    const button = await screen.findByRole('button', { name: 'Baixar PDF' })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    fireEvent.click(button)
    expect(exportStatement).toHaveBeenCalledTimes(1)
  })

  it('sem o parceiro carregado o download não trava: o nome vem da API (Content-Disposition) e o fallback é genérico', async () => {
    const user = userEvent.setup()
    vi.mocked(exportStatement).mockResolvedValue(undefined)
    vi.mocked(getEstablishment).mockImplementationOnce(() => new Promise(() => {}))
    renderExport({})

    const button = await screen.findByRole('button', { name: 'Baixar PDF' })
    expect(button).toBeEnabled()
    await user.click(button)
    await waitFor(() =>
      expect(exportStatement).toHaveBeenCalledWith(
        's-777',
        'pdf',
        'extrato-estabelecimento-2026-08.pdf',
      ),
    )
  })

  it('canViewPartnerStatementPage sozinho também enxerga os botões', async () => {
    renderExport({ permissions: ['canViewPartnerStatementPage'] })
    expect(await screen.findByRole('button', { name: 'Baixar PDF' })).toBeInTheDocument()
  })

  it('sem as duas permissões de extrato, não há botões', async () => {
    renderExport({ permissions: ['canManageMasterData'] })
    await screen.findByText('Vouchers do mês')
    expect(screen.queryByRole('button', { name: 'Baixar PDF' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Baixar Excel' })).not.toBeInTheDocument()
  })

  it('mês sem extrato: sem botões', async () => {
    renderExport({ empty: true })
    await screen.findByText('Sem movimento neste mês')
    expect(screen.queryByRole('button', { name: 'Baixar PDF' })).not.toBeInTheDocument()
  })

  it('durante o download os dois botões ficam desabilitados, "Gerando..." aparece e o 2º clique não repete', async () => {
    const user = userEvent.setup()
    let finish: () => void = () => undefined
    vi.mocked(exportStatement).mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    renderExport({})

    const pdf = await screen.findByRole('button', { name: 'Baixar PDF' })
    await user.click(pdf)
    const generating = await screen.findByRole('button', { name: 'Gerando...' })
    expect(generating).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Baixar Excel' })).toBeDisabled()
    await user.click(generating)
    await user.click(screen.getByRole('button', { name: 'Baixar Excel' }))
    expect(exportStatement).toHaveBeenCalledTimes(1)

    finish()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Baixar PDF' })).toBeEnabled())
  })

  it('429 vira toast em português com o tempo de espera, e a página continua de pé', async () => {
    const user = userEvent.setup()
    vi.mocked(exportStatement).mockRejectedValue(
      new ApiError({ message: 'Rate limit', status: 429, retryAfterSeconds: 120 }),
    )
    renderExport({})

    await user.click(await screen.findByRole('button', { name: 'Baixar PDF' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Erro no download')
    expect(description).toBe('Muitos downloads em sequência. Aguarde 2 minutos e tente de novo.')
    expect(description).not.toMatch(/Rate limit/)
    expect(screen.getByRole('button', { name: 'Baixar PDF' })).toBeEnabled()
    expect(screen.getByText('Vouchers do mês')).toBeInTheDocument()
  })

  it('falha sem resposta (rede) cai na frase de fallback', async () => {
    const user = userEvent.setup()
    vi.mocked(exportStatement).mockRejectedValue(new Error('boom'))
    renderExport({})

    await user.click(await screen.findByRole('button', { name: 'Baixar Excel' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(vi.mocked(notify.error).mock.calls[0][1]).toBe('Não foi possível baixar o extrato.')
  })

  it('OPEN mostra o aviso de arquivo parcial junto aos botões; CLOSED não', async () => {
    const { unmount } = renderExport({ status: 'OPEN' })
    await screen.findByRole('button', { name: 'Baixar PDF' })
    expect(
      document.querySelector('[data-slot="statement-export"] [data-slot="export-partial-notice"]'),
    ).toHaveTextContent('O mês ainda não fechou; o arquivo é parcial.')
    unmount()

    renderExport({ status: 'CLOSED' })
    await screen.findByRole('button', { name: 'Baixar PDF' })
    expect(document.querySelector('[data-slot="export-partial-notice"]')).toBeNull()
  })
})

describe('StatementDetailPage — extrato por sala (PP-198)', () => {
  const GAV = { id: 'co-1', name: 'GAV SPE Gramado', acronym: 'GAV', document: '11222333000181' }
  const BILLED = { companyId: 'co-1', name: 'GAV SPE Gramado', cnpj: '11222333000181' }
  const DIA = { id: 'u-dia', name: 'GRAMADO - DIA' }
  const NOITE = { id: 'u-noite', name: 'GRAMADO - NOITE' }
  const REVISOR = paganaUser({ permissions: ['canReviewStatements'] })
  const SEM_PERMISSAO = paganaUser({ permissions: ['canViewPartnerStatementPage'] })

  /** Os extratos do mês, como `GET /statements` os devolve — fora da ordem das salas. */
  function withSiblings(rows: StatementDetail[]) {
    vi.mocked(listStatements).mockResolvedValue({
      items: rows,
      total: rows.length,
      limit: 50,
      offset: 0,
    })
    vi.mocked(getStatementDetail).mockImplementation((id) =>
      Promise.resolve(rows.find((r) => r.id === id) ?? rows[0]),
    )
  }

  function renderAt(url = '/financeiro/extratos/est-1/2026-09', user = REVISOR) {
    return renderWithProviders(
      <>
        <Routes>
          <Route
            path="/financeiro/extratos/:establishmentId/:period"
            element={<StatementDetailPage />}
          />
        </Routes>
        <LocationProbe />
      </>,
      { user, initialEntries: [url] },
    )
  }

  function billingSlot(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[data-slot="statement-billing"]')
  }

  const noite = detail({
    id: 'noite',
    status: 'IN_REVIEW',
    salesUnit: NOITE,
    company: GAV,
    billedTo: BILLED,
    attachment: { key: 'nf.pdf', status: 'PRESENT' },
  })
  const dia = detail({
    id: 'dia',
    status: 'PENDING_ATTACHMENT',
    salesUnit: DIA,
    company: GAV,
    billedTo: BILLED,
  })
  const semSala = detail({
    id: 'sem',
    status: 'IN_REVIEW',
    salesUnit: null,
    company: GAV,
    billedTo: BILLED,
  })

  it('o cabeçalho mostra a sala e contra quem a nota é faturada', async () => {
    withSiblings([dia])
    renderAt()

    await waitFor(() => expect(billingSlot()).not.toBeNull())
    expect(billingSlot()).toHaveTextContent('Sala:GRAMADO - DIA')
    expect(billingSlot()).toHaveTextContent('Faturar contra:GAV · CNPJ 11.222.333/0001-81')
    // Um extrato só no mês: nada de lista de irmãos.
    expect(screen.queryByRole('navigation', { name: 'Outros extratos deste mês' })).toBeNull()
  })

  it('o extrato sem sala diz "Sem sala"; uma API sem sala nem empresa não mostra o bloco', async () => {
    withSiblings([semSala])
    const first = renderAt()
    expect(await screen.findByText('Sem sala')).toBeInTheDocument()
    first.unmount()

    withSiblings([detail({ id: 'antigo', billedTo: null })])
    renderAt()
    await screen.findByText('Extrato de Setembro')
    expect(billingSlot()).toBeNull()
  })

  it('sem ?extrato abre o primeiro na ordem das salas e lista os outros', async () => {
    withSiblings([semSala, noite, dia])
    renderAt()

    const nav = await screen.findByRole('navigation', { name: 'Outros extratos deste mês' })
    expect(nav).toHaveTextContent('Este parceiro tem 3 extratos neste mês, um por sala.')
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/financeiro/extratos/est-1/2026-09?extrato=dia',
      '/financeiro/extratos/est-1/2026-09?extrato=noite',
      '/financeiro/extratos/est-1/2026-09?extrato=sem',
    ])
    expect(links[0]).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('dia'))
  })

  it('?extrato abre aquele extrato, e os vouchers são só os da sala dele', async () => {
    withSiblings([dia, noite])
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=noite')

    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('noite'))
    expect(getStatementDetail).not.toHaveBeenCalledWith('dia')
    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(
        expect.objectContaining({
          establishment: 'est-1',
          period: '2026-09',
          salesUnit: ['u-noite'],
        }),
      ),
    )
    const nav = screen.getByRole('navigation', { name: 'Outros extratos deste mês' })
    expect(within(nav).getByRole('link', { name: /GRAMADO - NOITE/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('clicar num irmão troca de extrato sem sair do mês', async () => {
    const user = userEvent.setup()
    withSiblings([dia, noite])
    renderAt()

    const nav = await screen.findByRole('navigation', { name: 'Outros extratos deste mês' })
    await user.click(within(nav).getByRole('link', { name: /GRAMADO - NOITE/ }))

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/financeiro/extratos/est-1/2026-09?extrato=noite',
    )
    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('noite'))
  })

  it('um ?extrato que não é deste mês cai no primeiro, em vez de uma página vazia', async () => {
    withSiblings([noite, dia])
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=outro')

    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('dia'))
  })

  it('?nf=enviar abre o envio no extrato pedido', async () => {
    const segundo = detail({
      id: 'dia2',
      status: 'PENDING_ATTACHMENT',
      salesUnit: { id: 'u-z', name: 'ZZ' },
    })
    withSiblings([dia, segundo])
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=dia&nf=enviar')

    expect(await screen.findByRole('heading', { name: 'Enviar Nota Fiscal' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('nf=enviar'))
  })

  it('?nf=enviar com um ?extrato fora do mês não abre o envio no extrato que caiu no lugar', async () => {
    withSiblings([dia, noite])
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=outro&nf=enviar')

    await waitFor(() => expect(getStatementDetail).toHaveBeenCalledWith('dia'))
    await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('nf=enviar'))
    expect(screen.queryByRole('heading', { name: 'Enviar Nota Fiscal' })).toBeNull()
  })

  it('o extrato sem sala, entre extratos de sala, avisa que a lista mistura as salas e não acusa divergência', async () => {
    withSiblings([dia, { ...semSala, consumedTotalCents: 1 }])
    vi.mocked(listVouchers).mockResolvedValue(
      vouchersPage([voucher()], { count: 1, sumCents: 40000, quantitativeCount: 0 }),
    )
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=sem')

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).not.toHaveProperty('salesUnit')
    expect(
      await screen.findByText(/a lista mostra os vouchers do parceiro no mês/),
    ).toBeInTheDocument()
    await screen.findByText('Extrato de Setembro')
    expect(document.querySelector('[data-slot="total-divergence"]')).toBeNull()
  })

  it('aprovar vale só para o extrato aberto, e o resumo diz qual sala', async () => {
    const user = userEvent.setup()
    withSiblings([dia, noite])
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=noite')

    await user.click(await screen.findByRole('button', { name: /aprovar extrato/i }))
    const dialog = await screen.findByRole('dialog', { name: /Aprovar extratos/i })
    expect(within(dialog).getByText(/1 extrato · 1 parceiro · 1 sala/)).toBeInTheDocument()
    expect(within(dialog).getByText(/GRAMADO - NOITE/)).toBeInTheDocument()
  })

  it('sem canReviewStatements não há botões de aprovação, mesmo com irmãos', async () => {
    withSiblings([dia, noite])
    renderAt('/financeiro/extratos/est-1/2026-09?extrato=noite', SEM_PERMISSAO)

    await screen.findByRole('navigation', { name: 'Outros extratos deste mês' })
    expect(screen.queryByRole('button', { name: /aprovar extrato/i })).toBeNull()
  })
})
