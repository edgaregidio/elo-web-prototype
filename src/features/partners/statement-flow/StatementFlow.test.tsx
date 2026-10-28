import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useQuery } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { queryKeys } from '../../../lib/query/query-keys'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import type { Establishment } from '../../establishments/types/establishment.types'
import { downloadBlob } from '../../../lib/download'
import type {
  BatchTransitionResult,
  StatementDetail,
  StatementListItem,
} from '../../statements/types/statement.types'
import {
  getStatementDetail,
  listStatements,
  transitionStatement,
  transitionStatementsBatch,
} from '../../statements/api/statements-api'
import { STATEMENT_REJECTION_REASON_MAX_LENGTH } from '../../statements/rejection-reason'
import { toMonthlyStatement } from './monthly-statement'
import { StatementFlowModals } from './StatementFlow'
import { useStatementFlow } from './use-statement-flow'

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'LUGANO',
  document: '12.345.678/0001-00',
  city: 'Gramado - RS',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: 30,
  companies: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const approved: StatementListItem = {
  id: 'statement-1',
  period: '2026-08',
  status: 'APPROVED',
  consumedCount: 12,
  exceptionsApprovedCount: 0,
  totalDueCents: 120000,
  attachment: { key: 'k', present: true },
  statusChangedAt: '2026-09-01T00:00:00.000Z',
}

vi.mock('../../establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(() => Promise.resolve(establishment)),
  updateEstablishment: vi.fn(),
}))

vi.mock('../../statements/api/statements-api', () => ({
  listStatements: vi.fn(),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
  transitionStatementsBatch: vi.fn(),
  attachStatementDocument: vi.fn(),
  removeStatementAttachment: vi.fn(),
}))

vi.mock('../../../lib/download', () => ({
  downloadBlob: vi.fn(),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function page(items: StatementListItem[]) {
  return { items, total: items.length, limit: 10, offset: 0 }
}

function batchResult(items: BatchTransitionResult['items']): BatchTransitionResult {
  const applied = items.filter((i) => i.outcome === 'APPLIED').length
  return { items, applied, refused: items.length - applied }
}

/**
 * Harness mínimo no lugar da tabela: lista os extratos da API e, por linha,
 * só "Ver Detalhes" (abre o popover). Na aba Financeiro (PP-102) essa é a
 * única porta de entrada — análise/aprovar/rejeitar/pagar só abrem a partir
 * dos botões do próprio popover, não de ações por linha da tabela.
 */
function Harness() {
  const flow = useStatementFlow({ establishmentId: establishment.id })
  const statementsQuery = useQuery({
    queryKey: queryKeys.statements.list({ establishment: establishment.id }),
    queryFn: () => listStatements({ establishment: establishment.id }),
  })
  const rows = (statementsQuery.data?.items ?? []).map(toMonthlyStatement)

  return (
    <>
      {rows.map((statement) => (
        <div key={statement.id}>
          <span>{statement.invoiceCode}</span>
          {statement.status === 'PAID' && <span>Paga</span>}
          <button type="button" onClick={() => void flow.openStatement(statement)}>
            Ver Detalhes
          </button>
        </div>
      ))}
      <StatementFlowModals flow={flow} />
    </>
  )
}

// Com a PP-51, as transições da fatura (análise, aprovar/rejeitar, pagar)
// ficam atrás de canReviewStatements.
function renderFlow(permissions: string[] = ['canManageMasterData', 'canReviewStatements']) {
  return renderWithProviders(<Harness />, { user: paganaUser({ permissions }) })
}

/** Abre o popover de gestão (único jeito de chegar às ações, PP-102). */
async function openPopover(month: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
  const heading = await screen.findByRole('heading', { name: `Extrato de ${month}` })
  return heading.closest('.max-w-lg') as HTMLElement
}

/** Abre o popover de um extrato APROVADO e clica em "Confirmar Pagamento" nele. */
async function openConfirmModal(): Promise<HTMLElement> {
  const popover = await openPopover('Agosto')
  fireEvent.click(within(popover).getByRole('button', { name: 'Confirmar Pagamento' }))
  const heading = await screen.findByRole('heading', { name: 'Confirmar pagamento?' })
  return heading.closest('div') as HTMLElement
}

describe('useStatementFlow / StatementFlowModals', () => {
  afterEach(() => {
    vi.clearAllMocks()
    // Sem sobra de mockResolvedValueOnce/mockRejectedValue entre os testes.
    vi.mocked(listStatements).mockReset()
    vi.mocked(transitionStatement).mockReset()
    vi.mocked(getStatementDetail).mockReset()
    vi.mocked(transitionStatementsBatch).mockReset()
  })

  it('"Confirmar pagamento" chama PATCH MARK_PAID e o "Paga" vem da API recarregada', async () => {
    vi.mocked(listStatements)
      .mockResolvedValueOnce(page([approved]))
      .mockResolvedValue(page([{ ...approved, status: 'PAID' }]))
    vi.mocked(transitionStatement).mockResolvedValue({
      ...approved,
      status: 'PAID',
    } as unknown as StatementDetail)

    renderFlow()

    const modal = await openConfirmModal()
    expect(screen.queryAllByText('Paga')).toHaveLength(0)
    // O modal cita o parceiro pelo nome.
    expect(await within(modal).findByText('LUGANO')).toBeInTheDocument()

    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'MARK_PAID',
        reason: undefined,
      }),
    )
    // Pago só depois que a lista volta da API com status PAID.
    await waitFor(() => expect(listStatements).toHaveBeenCalledTimes(2))
    expect((await screen.findAllByText('Paga')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Confirmar pagamento?' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Extrato de Agosto' })).toBeNull()
    expect(notify.success).toHaveBeenCalledWith('Fatura marcada como paga')
  })

  it('409 de fatura já paga em outra aba: recarrega da API e fecha o modal', async () => {
    vi.mocked(listStatements)
      .mockResolvedValueOnce(page([approved]))
      .mockResolvedValue(page([{ ...approved, status: 'PAID' }]))
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({
        message: 'A API respondeu com status 409',
        status: 409,
        code: 'STATEMENT_ILLEGAL_TRANSITION',
      }),
    )

    renderFlow()

    const modal = await openConfirmModal()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() => expect(listStatements).toHaveBeenCalledTimes(2))
    expect((await screen.findAllByText('Paga')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Confirmar pagamento?' })).toBeNull()
  })

  it('se o PATCH falha, a fatura não vira "Paga" no estado local', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
    )

    renderFlow()

    const modal = await openConfirmModal()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() => expect(transitionStatement).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(within(modal).getByRole('button', { name: 'Confirmar pagamento' })).toBeEnabled(),
    )
    expect(screen.queryAllByText('Paga')).toHaveLength(0)
    expect(screen.getByRole('heading', { name: 'Confirmar pagamento?' })).toBeInTheDocument()
  })

  it('404 ao rejeitar: recarrega da API e fecha o modal de rejeição', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements)
      .mockResolvedValueOnce(page([inReview]))
      .mockResolvedValue(page([]))
    vi.mocked(transitionStatement).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 404', status: 404 }),
    )

    renderFlow()

    const popover = await openPopover('Agosto')
    fireEvent.click(within(popover).getByRole('button', { name: 'Rejeitar Fatura' }))
    const heading = await screen.findByRole('heading', { name: 'Rejeitar Fatura?' })
    const modal = heading.closest('div') as HTMLElement
    fireEvent.change(within(modal).getByRole('textbox'), { target: { value: 'NF ilegível' } })
    fireEvent.click(within(modal).getByRole('button', { name: 'Rejeitar Fatura' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'REJECT',
        reason: 'NF ilegível',
      }),
    )
    await waitFor(() => expect(listStatements).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Rejeitar Fatura?' })).toBeNull(),
    )
  })

  describe('limite do motivo da rejeição (PP-471)', () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }

    async function openRejectModal() {
      vi.mocked(listStatements).mockResolvedValue(page([inReview]))
      vi.mocked(getStatementDetail).mockRejectedValue(new Error('sem detalhe'))
      renderFlow()
      const popover = await openPopover('Agosto')
      fireEvent.click(within(popover).getByRole('button', { name: 'Rejeitar Fatura' }))
      const heading = await screen.findByRole('heading', { name: 'Rejeitar Fatura?' })
      return heading.closest('div') as HTMLElement
    }

    it('o contador aparece ligado ao campo e acompanha o que é digitado', async () => {
      const user = userEvent.setup()
      const modal = await openRejectModal()

      const field = within(modal).getByLabelText(/motivo da rejeição/i)
      expect(field).toHaveAttribute('maxlength', String(STATEMENT_REJECTION_REASON_MAX_LENGTH))
      // O contador é a descrição acessível do campo — lida ao focar, não a
      // cada tecla.
      expect(field).toHaveAccessibleDescription('Restam 1000 caracteres')

      await user.type(field, 'NF ilegível')
      expect(field).toHaveAccessibleDescription('Restam 989 caracteres')
    })

    it('o campo para em 1000 caracteres, e o motivo no limite ainda é enviado', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatement).mockResolvedValue({} as StatementDetail)
      const modal = await openRejectModal()

      const field = within(modal).getByLabelText(/motivo da rejeição/i)
      await user.click(field)
      await user.paste('a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH + 200))
      expect(field).toHaveValue('a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH))
      await user.type(field, 'b')
      expect(field).toHaveValue('a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH))
      expect(field).toHaveAccessibleDescription('Limite de 1000 caracteres atingido')

      fireEvent.click(within(modal).getByRole('button', { name: 'Rejeitar Fatura' }))
      await waitFor(() =>
        expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
          action: 'REJECT',
          reason: 'a'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH),
        }),
      )
    })

    it('mesmo um valor que não passou pelo maxLength do navegador é cortado no limite', async () => {
      const modal = await openRejectModal()

      const field = within(modal).getByLabelText(/motivo da rejeição/i)
      fireEvent.change(field, { target: { value: 'x'.repeat(1500) } })
      expect(field).toHaveValue('x'.repeat(STATEMENT_REJECTION_REASON_MAX_LENGTH))
    })

    it('só espaços não habilitam a rejeição', async () => {
      const user = userEvent.setup()
      const modal = await openRejectModal()

      const confirm = within(modal).getByRole('button', { name: 'Rejeitar Fatura' })
      expect(confirm).toBeDisabled()
      await user.type(within(modal).getByLabelText(/motivo da rejeição/i), '   ')
      expect(confirm).toBeDisabled()
    })

    it('o 400 de um motivo recusado ainda chega ao operador com texto claro, e o modal fica', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatement).mockRejectedValue(
        new ApiError({ message: 'A API respondeu com status 400', status: 400 }),
      )
      const modal = await openRejectModal()

      await user.type(within(modal).getByLabelText(/motivo da rejeição/i), 'NF ilegível')
      fireEvent.click(within(modal).getByRole('button', { name: 'Rejeitar Fatura' }))

      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      const [, description] = vi.mocked(notify.error).mock.calls[0]
      expect(description).toMatch(/no máximo 1000 caracteres/)
      expect(screen.getByRole('heading', { name: 'Rejeitar Fatura?' })).toBeInTheDocument()
    })
  })

  describe('aprovação unitária — mesma rota e mesmo modal do fechamento em lote (PP-73)', () => {
    const inReview: StatementListItem = {
      ...approved,
      status: 'IN_REVIEW',
      billedTo: { companyId: 'co-1', name: 'GAV SPE', cnpj: '11222333000181' },
      hasAttachment: true,
    }

    async function openApproveDialog() {
      vi.mocked(listStatements).mockResolvedValue(page([inReview]))
      // Sem detalhe: o popover fica com a própria linha (que traz billedTo/NF).
      vi.mocked(getStatementDetail).mockRejectedValue(new Error('sem detalhe'))
      renderFlow()
      const popover = await openPopover('Agosto')
      fireEvent.click(within(popover).getByRole('button', { name: 'Aprovar Fatura' }))
      return screen.findByRole('dialog')
    }

    /** As DUAS conferências do checklist — CNPJ e valor, separadas. */
    async function checkChecklist(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
      for (const checkbox of within(dialog).getAllByRole('checkbox')) {
        await user.click(checkbox)
      }
    }

    it('exige as duas conferências do checklist e a senha antes de habilitar a confirmação', async () => {
      const user = userEvent.setup()
      const dialog = await openApproveDialog()

      // Só abrir o modal não aprova nada.
      expect(transitionStatementsBatch).not.toHaveBeenCalled()
      const confirm = within(dialog).getByRole('button', { name: 'Aprovar' })
      expect(confirm).toBeDisabled()
      expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2)

      await checkChecklist(user, dialog)
      expect(confirm).toBeDisabled()

      await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
      expect(confirm).toBeEnabled()
    })

    it('aprova pela rota de lote (POST /statements/transitions) com um id só', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatementsBatch).mockResolvedValue(
        batchResult([{ statementId: 'statement-1', outcome: 'APPLIED' }]),
      )
      const dialog = await openApproveDialog()

      await checkChecklist(user, dialog)
      await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
      await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

      await waitFor(() => expect(transitionStatementsBatch).toHaveBeenCalled())
      expect(vi.mocked(transitionStatementsBatch).mock.calls[0][0]).toEqual({
        statementIds: ['statement-1'],
        action: 'APPROVE',
        reason: undefined,
        password: 'minha-senha',
      })
      // Nunca pelo PATCH unitário: a exigência de senha/checklist é da rota de lote.
      expect(transitionStatement).not.toHaveBeenCalled()
      await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Fatura aprovada'))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('senha incorreta: o modal continua aberto e nenhuma fatura é aprovada', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatementsBatch).mockRejectedValue(
        new ApiError({ status: 422, code: 'APPROVAL_PASSWORD_INVALID', message: 'bad' }),
      )
      const dialog = await openApproveDialog()

      await checkChecklist(user, dialog)
      await user.type(within(dialog).getByLabelText(/sua senha/i), 'errada')
      await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

      expect(await screen.findByText(/nenhum extrato foi aprovado/i)).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(notify.success).not.toHaveBeenCalled()
    })

    it('item recusado pela API (409): toast de erro e o modal fecha', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatementsBatch).mockResolvedValue(
        batchResult([
          {
            statementId: 'statement-1',
            outcome: 'REFUSED',
            code: 'STATEMENT_ILLEGAL_TRANSITION',
            status: 409,
          },
        ]),
      )
      const dialog = await openApproveDialog()

      await checkChecklist(user, dialog)
      await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
      await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith('Fatura não aprovada', expect.any(String)),
      )
      expect(notify.success).not.toHaveBeenCalled()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('um 500 do item não fala de "demais": o pedido só levou esta fatura', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatementsBatch).mockResolvedValue(
        batchResult([{ statementId: 'statement-1', outcome: 'REFUSED', status: 500 }]),
      )
      const dialog = await openApproveDialog()

      await checkChecklist(user, dialog)
      await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
      await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      const [title, description] = vi.mocked(notify.error).mock.calls[0]
      expect(title).toBe('Fatura não aprovada')
      expect(description).not.toMatch(/demais/)
    })

    it('uma resposta sem o item da fatura não é anunciada como aprovação', async () => {
      const user = userEvent.setup()
      vi.mocked(transitionStatementsBatch).mockResolvedValue(batchResult([]))
      const dialog = await openApproveDialog()

      await checkChecklist(user, dialog)
      await user.type(within(dialog).getByLabelText(/sua senha/i), 'minha-senha')
      await user.click(within(dialog).getByRole('button', { name: 'Aprovar' }))

      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      expect(vi.mocked(notify.error).mock.calls[0][0]).toBe('Fatura não aprovada')
      expect(notify.success).not.toHaveBeenCalled()
    })

    it('pelo detalhe, `attachment: null` bloqueia a aprovação por falta de NF', async () => {
      // O detalhe RESOLVE o anexo: `null` é "não há NF". Mapeado como
      // `attachment?.present`, virava `undefined` ("não sei") e o modal deixava
      // aprovar — irreversível — um extrato sem nota fiscal.
      const detail = {
        id: inReview.id,
        period: inReview.period,
        status: 'IN_REVIEW',
        consumedCount: inReview.consumedCount,
        exceptionsApprovedCount: 0,
        totalDueCents: inReview.totalDueCents,
        attachment: null,
        statusChangedAt: inReview.statusChangedAt,
        billedTo: inReview.billedTo,
      } as StatementDetail
      vi.mocked(getStatementDetail).mockResolvedValue(detail)
      vi.mocked(listStatements).mockResolvedValue(page([inReview]))
      renderFlow()

      fireEvent.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
      await screen.findByRole('heading', { name: 'Extrato de Agosto' })
      // Espera o detalhe substituir a linha (a NF some do painel).
      await waitFor(() => expect(screen.queryByRole('button', { name: /baixar/i })).toBeNull())
      fireEvent.click(screen.getByRole('button', { name: 'Aprovar Fatura' }))

      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText(/sem nota fiscal/i)).toBeInTheDocument()
    })
  })

  it('Rejeitar exige motivo: sem texto o botão fica desabilitado; com motivo envia REJECT', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements).mockResolvedValue(page([inReview]))
    vi.mocked(transitionStatement).mockResolvedValue({} as StatementDetail)

    renderFlow()

    const popover = await openPopover('Agosto')
    fireEvent.click(within(popover).getByRole('button', { name: 'Rejeitar Fatura' }))
    const heading = await screen.findByRole('heading', { name: 'Rejeitar Fatura?' })
    const modal = heading.closest('div') as HTMLElement
    const confirm = within(modal).getByRole('button', { name: 'Rejeitar Fatura' })

    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    // Só espaços também não conta como motivo.
    fireEvent.change(within(modal).getByRole('textbox'), { target: { value: '   ' } })
    expect(confirm).toBeDisabled()
    expect(transitionStatement).not.toHaveBeenCalled()

    fireEvent.change(within(modal).getByRole('textbox'), {
      target: { value: 'Valor divergente' },
    })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'REJECT',
        reason: 'Valor divergente',
      }),
    )
  })

  it('openStatement abre o popover com o detalhe da API e leva ao "Confirmar pagamento?"', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      ...approved,
      consumedTotalCents: 120000,
      exceptionsTotalCents: 0,
      attachment: { key: 'k', present: true },
    })

    renderFlow()

    fireEvent.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
    const heading = await screen.findByRole('heading', { name: 'Extrato de Agosto' })
    expect(getStatementDetail).toHaveBeenCalledWith('statement-1')
    const popover = heading.closest('.max-w-lg') as HTMLElement
    // O painel da NF (PP-67): com o arquivo no bucket, dá para ver e baixar.
    expect(within(popover).getByRole('button', { name: /ver nf/i })).toBeInTheDocument()
    expect(within(popover).getByRole('button', { name: /baixar/i })).toBeInTheDocument()

    fireEvent.click(within(popover).getByRole('button', { name: 'Confirmar Pagamento' }))

    expect(await screen.findByRole('heading', { name: 'Confirmar pagamento?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Extrato de Agosto' })).toBeNull()
  })

  it('Q = 1: popover e confirmação mostram "+ 1 quantitativo" e a contagem não muda (PP-95)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([{ ...approved, quantitativeCount: 1 }]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      ...approved,
      quantitativeCount: 1,
      consumedTotalCents: 120000,
      exceptionsTotalCents: 0,
      attachment: { key: 'k', present: true },
    })
    renderFlow()

    const popover = await openPopover('Agosto')
    expect(within(popover).getByText('+ 1 quantitativo')).toBeInTheDocument()
    expect(within(popover).getByText('12')).toBeInTheDocument()

    fireEvent.click(within(popover).getByRole('button', { name: 'Confirmar Pagamento' }))
    await screen.findByRole('heading', { name: 'Confirmar pagamento?' })
    expect(screen.getByText('+ 1 quantitativo')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
  })

  it('Q = 0 ou campo ausente: nenhuma menção a quantitativo no popover', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      ...approved,
      quantitativeCount: 0,
      consumedTotalCents: 120000,
      exceptionsTotalCents: 0,
      attachment: { key: 'k', present: true },
    })
    renderFlow()

    await openPopover('Agosto')
    expect(screen.queryByText(/quantitativo/i)).not.toBeInTheDocument()
  })

  it('openStatement sem detalhe (falha na API) usa a própria linha; sem canReviewStatements não há ações', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockRejectedValue(new Error('falha de rede'))

    renderFlow(['canManageMasterData'])

    fireEvent.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
    const heading = await screen.findByRole('heading', { name: 'Extrato de Agosto' })
    const popover = heading.closest('.max-w-lg') as HTMLElement

    expect(within(popover).queryByRole('button', { name: 'Confirmar Pagamento' })).toBeNull()
    fireEvent.click(within(popover).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('heading', { name: 'Extrato de Agosto' })).toBeNull()
  })

  it('"Ver Detalhes" preenche o period do extrato — o nome do arquivo baixado usa o período, não o id', async () => {
    const user = userEvent.setup()
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      id: approved.id,
      period: '2026-08',
      status: 'SUBMITTED',
      consumedCount: approved.consumedCount,
      consumedTotalCents: 0,
      exceptionsApprovedCount: 0,
      exceptionsTotalCents: 0,
      totalDueCents: approved.totalDueCents,
      attachment: { key: 'k', present: true, url: 'https://s3.example/nf.pdf' },
      statusChangedAt: '2026-09-01T00:00:00.000Z',
    })
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('pdf', { status: 200 }))

    renderFlow()

    await user.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
    await screen.findByRole('heading', { name: /extrato de/i })
    await user.click(await screen.findByRole('button', { name: /baixar/i }))

    await waitFor(() => expect(downloadBlob).toHaveBeenCalled())
    const [, filename] = vi.mocked(downloadBlob).mock.calls[0]
    // Sem `period`, o `StatementInvoicePanel` cairia no fallback `?? statement.id`
    // do nome do arquivo — "NF-LUGANO-statement-1.pdf" em vez do período real.
    expect(filename).toContain('2026-08')
    expect(filename).toContain('LUGANO')
    expect(filename).not.toContain(approved.id)
    fetchSpy.mockRestore()
  })

  it('NF com o storage indisponível (PP-62): não é "sem NF" — o passo Nota Fiscal fica apagado e não há Baixar', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockResolvedValue({
      ...approved,
      consumedTotalCents: 0,
      exceptionsTotalCents: 0,
      attachment: { key: 'k', status: 'UNAVAILABLE', error: 'STORAGE_UNAVAILABLE' },
    })

    renderFlow()

    fireEvent.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
    const heading = await screen.findByRole('heading', { name: 'Extrato de Agosto' })
    const popover = heading.closest('.max-w-lg') as HTMLElement
    expect(
      await within(popover).findByText('Não foi possível verificar o arquivo agora'),
    ).toBeInTheDocument()
    expect(within(popover).queryByRole('button', { name: /baixar/i })).toBeNull()
    expect(within(popover).getByRole('button', { name: /tentar novamente/i })).toBeInTheDocument()
  })

  it('sem canViewMonetaryTotals o popover não mostra o "Valor a Repassar" (PP-51)', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(getStatementDetail).mockRejectedValue(new Error('falha de rede'))

    renderFlow(['canManageMasterData'])

    fireEvent.click(await screen.findByRole('button', { name: 'Ver Detalhes' }))
    await screen.findByRole('heading', { name: 'Extrato de Agosto' })
    expect(screen.queryByText('Valor a Repassar')).toBeNull()
  })
})
