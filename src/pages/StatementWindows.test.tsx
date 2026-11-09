import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { RequirePermission } from '../routes'
import { StatementWindows } from './StatementWindows'
import {
  listStatementWindowHistory,
  listStatementWindows,
  updateStatementWindow,
} from '../features/statement-windows/api/statement-windows-api'
import type {
  StatementWindow,
  StatementWindowStatement,
} from '../features/statement-windows/types/statement-window.types'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'

vi.mock('../features/statement-windows/api/statement-windows-api', () => ({
  listStatementWindows: vi.fn(),
  updateStatementWindow: vi.fn(),
  listStatementWindowHistory: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const mockList = vi.mocked(listStatementWindows)
const mockUpdate = vi.mocked(updateStatementWindow)
const mockHistory = vi.mocked(listStatementWindowHistory)

/** O Financeiro do seed: janelas e revisão de extratos. */
const FINANCEIRO = paganaUser({
  permissions: ['canManageStatementWindows', 'canReviewStatements'],
})
const SO_JANELAS = paganaUser({ permissions: ['canManageStatementWindows'] })
const SEM_FLAG = paganaUser({ permissions: ['canReviewStatements'] })

function statement(overrides: Partial<StatementWindowStatement> = {}): StatementWindowStatement {
  return {
    statementId: 'st-1',
    salesUnit: { id: 'su-1', name: 'GRAMADO - DIA' },
    company: { id: 'co-1', name: 'GAV SPE Gramado', acronym: 'GAV-GR', document: '11222333000181' },
    status: 'PENDING_ATTACHMENT',
    hasAttachment: false,
    ...overrides,
  }
}

function closingWindow(overrides: Partial<StatementWindow> = {}): StatementWindow {
  return {
    establishmentId: 'est-lugano',
    name: 'LUGANO',
    statementClosingDay: null,
    pendingClosingDay: null,
    effectiveFrom: null,
    currentPeriod: '2026-10',
    nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
    billingCompany: null,
    situation: 'AWAITING_INVOICE',
    lastClosedPeriod: {
      period: '2026-09',
      closedAt: '2026-10-01T03:00:00.000Z',
      statements: [statement()],
    },
    ...overrides,
  }
}

const ROWS: StatementWindow[] = [
  closingWindow(),
  closingWindow({
    establishmentId: 'est-boi',
    name: 'BOI NA BRASA',
    statementClosingDay: 10,
    pendingClosingDay: 20,
    effectiveFrom: '2026-11',
    nextStatementCloseAt: '2026-10-11T00:00:00.000Z',
    situation: 'INVOICE_RECEIVED',
    lastClosedPeriod: {
      period: '2026-09',
      closedAt: '2026-09-11T00:00:00.000Z',
      statements: [statement({ status: 'SUBMITTED', hasAttachment: true })],
    },
  }),
  closingWindow({
    establishmentId: 'est-novo',
    name: 'NOVO PARCEIRO',
    situation: 'OPEN_WINDOW',
    lastClosedPeriod: null,
  }),
  closingWindow({
    establishmentId: 'est-quitado',
    name: 'QUITADO',
    statementClosingDay: 31,
    situation: 'SETTLED',
    lastClosedPeriod: {
      period: '2026-09',
      closedAt: '2026-10-01T00:00:00.000Z',
      statements: [statement({ status: 'PAID', hasAttachment: true })],
    },
  }),
]

function page(items: StatementWindow[]) {
  return { items, total: items.length, limit: 10, offset: 0 }
}

function renderScreen(entry = '/financeiro/janelas', user = FINANCEIRO) {
  return renderWithProviders(
    <Routes>
      <Route element={<RequirePermission requirement="canManageStatementWindows" />}>
        <Route path="/financeiro/janelas" element={<StatementWindows />} />
      </Route>
      <Route path="/" element={<div>fora das janelas</div>} />
    </Routes>,
    { user, initialEntries: [entry] },
  )
}

function rowOf(name: string): HTMLElement {
  const cell = screen.getByText(name)
  const row = cell.closest('tr')
  if (!row) throw new Error(`linha de ${name} não encontrada`)
  return row
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-26T12:00:00.000Z'))
  mockList.mockResolvedValue(page(ROWS))
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  sessionStorage.clear()
})

describe('StatementWindows (PP-68)', () => {
  it('mostra o dia, a troca agendada, o próximo fechamento e cada situação', async () => {
    renderScreen()

    await screen.findByText('LUGANO')
    const lugano = rowOf('LUGANO')
    expect(within(lugano).getByText('Último dia do mês')).toBeInTheDocument()
    expect(within(lugano).getByText('31/10/2026')).toBeInTheDocument()
    expect(within(lugano).getByText('Setembro/2026')).toBeInTheDocument()
    expect(within(lugano).getByText('Aguardando NF do parceiro')).toBeInTheDocument()
    expect(within(lugano).getByText('Fechado há 25 dias')).toBeInTheDocument()

    const boi = rowOf('BOI NA BRASA')
    expect(within(boi).getByText('Dia 10')).toBeInTheDocument()
    expect(
      within(boi).getByText('Troca agendada: Dia 20 a partir de Novembro/2026'),
    ).toBeInTheDocument()
    expect(within(boi).getByText('10/10/2026')).toBeInTheDocument()
    expect(within(boi).getByText('NF recebida')).toBeInTheDocument()

    expect(within(rowOf('NOVO PARCEIRO')).getByText('Sem fechamento ainda')).toBeInTheDocument()
    expect(within(rowOf('QUITADO')).getByText('Quitado')).toBeInTheDocument()
  })

  it('a aba de situação filtra na API e fica na URL', async () => {
    renderScreen()
    await screen.findByText('BOI NA BRASA')

    fireEvent.click(screen.getByRole('button', { name: 'Aguardando NF do parceiro' }))

    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({ situation: 'AWAITING_INVOICE' }),
      ),
    )
  })

  it('o filtro "Último dia do mês" vai como closingDay=last', async () => {
    renderScreen('/financeiro/janelas?closingDay=last')

    await waitFor(() =>
      expect(mockList).toHaveBeenCalledWith(expect.objectContaining({ closingDay: 'last' })),
    )
  })

  it('"Enviar NF" leva à página do extrato com o envio aberto, só para quem revisa', async () => {
    renderScreen()

    await screen.findByText('LUGANO')
    const link = within(rowOf('LUGANO')).getByRole('link', { name: /enviar nf/i })
    expect(link).toHaveAttribute(
      'href',
      '/financeiro/extratos/est-lugano/2026-09?extrato=st-1&nf=enviar',
    )
    // Só a linha com NF pendente tem o atalho.
    expect(screen.getAllByRole('link', { name: /enviar nf/i })).toHaveLength(1)
  })

  it('sem canReviewStatements não há "Enviar NF"', async () => {
    renderScreen('/financeiro/janelas', SO_JANELAS)
    await screen.findByText('LUGANO')

    expect(screen.queryByRole('link', { name: /enviar nf/i })).not.toBeInTheDocument()
  })

  it('altera o dia de um parceiro para 20', async () => {
    mockUpdate.mockResolvedValue(closingWindow({ pendingClosingDay: 20, effectiveFrom: '2026-11' }))
    renderScreen()
    await screen.findByText('LUGANO')

    fireEvent.click(screen.getByRole('button', { name: 'Alterar dia de fechamento de LUGANO' }))
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(/A mudança vale a partir do próximo período/),
    ).toBeInTheDocument()

    fireEvent.change(within(dialog).getByLabelText('Dia de fechamento'), {
      target: { value: '20' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('est-lugano', 20))
    expect(notify.success).toHaveBeenCalledWith(
      'Dia de fechamento alterado',
      'LUGANO: Dia 20 a partir de Novembro/2026.',
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('o modal avisa sobre os dias 29 a 31', async () => {
    renderScreen()
    await screen.findByText('LUGANO')

    fireEvent.click(screen.getByRole('button', { name: 'Alterar dia de fechamento de LUGANO' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('note')).not.toBeInTheDocument()

    fireEvent.change(within(dialog).getByLabelText('Dia de fechamento'), {
      target: { value: '31' },
    })
    expect(within(dialog).getByRole('note')).toHaveTextContent(
      'Em meses sem o dia 31 (fevereiro e os meses de 30 dias), o extrato fecha no último dia do mês.',
    )
  })

  it('com troca agendada, voltar ao dia vigente cancela a troca', async () => {
    mockUpdate.mockResolvedValue(
      closingWindow({ establishmentId: 'est-boi', name: 'BOI NA BRASA', statementClosingDay: 10 }),
    )
    renderScreen()
    await screen.findByText('BOI NA BRASA')

    fireEvent.click(
      screen.getByRole('button', { name: 'Alterar dia de fechamento de BOI NA BRASA' }),
    )
    const dialog = await screen.findByRole('dialog')
    // Abre no agendado, mostrando os dois.
    expect(within(dialog).getByLabelText('Dia de fechamento')).toHaveValue('20')
    expect(within(dialog).getByText('Vigente').closest('div')).toHaveTextContent('Dia 10')
    expect(within(dialog).getByText('Dia 20 a partir de Novembro/2026')).toBeInTheDocument()

    fireEvent.change(within(dialog).getByLabelText('Dia de fechamento'), {
      target: { value: '10' },
    })
    expect(within(dialog).getByText(/salvar cancela a troca agendada/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('est-boi', 10))
    expect(notify.success).toHaveBeenCalledWith('Troca agendada cancelada', 'BOI NA BRASA: Dia 10.')
  })

  it('salvar sem mudar nada fecha o modal sem chamar a API', async () => {
    renderScreen()
    await screen.findByText('LUGANO')

    fireEvent.click(screen.getByRole('button', { name: 'Alterar dia de fechamento de LUGANO' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('o 400 da API vira "Dia de fechamento inválido."', async () => {
    mockUpdate.mockRejectedValue(new ApiError({ status: 400, message: 'Bad Request' }))
    renderScreen()
    await screen.findByText('LUGANO')

    fireEvent.click(screen.getByRole('button', { name: 'Alterar dia de fechamento de LUGANO' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Dia de fechamento'), {
      target: { value: '5' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Falha ao alterar o dia de fechamento',
        'Dia de fechamento inválido.',
      ),
    )
  })

  it('o histórico mostra quem mudou, quando e o que', async () => {
    mockHistory.mockResolvedValue({
      items: [
        {
          changedAt: '2026-10-21T13:30:00.000Z',
          changedBy: { id: 'u2', name: 'Financeiro GAV' },
          change: 'SCHEDULE_CANCELLED',
          from: 20,
          to: 10,
          effectiveFrom: '2026-11',
        },
        {
          changedAt: '2026-10-20T12:00:00.000Z',
          changedBy: { id: 'u1', name: null },
          change: 'SCHEDULED',
          from: 10,
          to: 20,
          effectiveFrom: '2026-11',
        },
      ],
      total: 2,
      limit: 200,
      offset: 0,
    })
    renderScreen()
    await screen.findByText('BOI NA BRASA')

    fireEvent.click(screen.getByRole('button', { name: 'Histórico de BOI NA BRASA' }))
    const drawer = await screen.findByRole('dialog', {
      name: 'Histórico do dia de fechamento — BOI NA BRASA',
    })

    expect(mockHistory).toHaveBeenCalledWith('est-boi', { limit: 200 })
    expect(await within(drawer).findByText('Troca agendada cancelada')).toBeInTheDocument()
    expect(within(drawer).getByText('Dia 10 → Dia 20')).toBeInTheDocument()
    expect(within(drawer).getByText('A partir de Novembro/2026')).toBeInTheDocument()
    expect(within(drawer).getByText(/Financeiro GAV/)).toBeInTheDocument()
    expect(within(drawer).getByText(/Conta removida/)).toBeInTheDocument()
  })

  it('sem canManageStatementWindows a rota redireciona', async () => {
    renderScreen('/financeiro/janelas', SEM_FLAG)

    expect(await screen.findByText('fora das janelas')).toBeInTheDocument()
    expect(mockList).not.toHaveBeenCalled()
  })
})
