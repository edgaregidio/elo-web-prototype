import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { StatementDetailPage } from './StatementDetailPage'
import {
  getStatementDetail,
  listStatements,
  transitionStatement,
  transitionStatementsBatch,
} from '../features/statements/api/statements-api'
import type { StatementDetail, StatementListItem } from '../features/statements/types/statement.types'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/statements/api/statements-api', () => ({
  listStatements: vi.fn(),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
  transitionStatementsBatch: vi.fn(),
  attachStatementDocument: vi.fn(),
  removeStatementAttachment: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() => Promise.resolve({ id: 'est-1', name: 'LUGANO' })),
}))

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

afterEach(() => {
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
      limit: 1,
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
    expect(
      await screen.findByText(/Não encontramos um extrato deste parceiro/),
    ).toBeInTheDocument()
    expect(getStatementDetail).not.toHaveBeenCalled()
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

  it('PP-22: o 400 da requisição não manda revisar uma seleção que não existe', async () => {
    const user = userEvent.setup()
    vi.mocked(transitionStatementsBatch).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 400', status: 400 }),
    )
    await openApproveDialog(user)

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [title, description] = vi.mocked(notify.error).mock.calls[0]
    expect(title).toBe('Nenhum extrato foi movido')
    expect(description).toBe('O pedido não foi aceito. Atualize a lista e tente de novo.')
  })
})
