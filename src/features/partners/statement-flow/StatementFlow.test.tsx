import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useQuery } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { queryKeys } from '../../../lib/query/query-keys'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import type { Establishment } from '../../establishments/types/establishment.types'
import type { StatementDetail, StatementListItem } from '../../statements/types/statement.types'
import {
  getStatementDetail,
  listStatements,
  transitionStatement,
} from '../../statements/api/statements-api'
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
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const approved: StatementListItem = {
  id: 'statement-1',
  establishmentId: establishment.id,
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
  deactivateEstablishment: vi.fn(),
}))

vi.mock('../../statements/api/statements-api', () => ({
  listStatements: vi.fn(),
  getStatementDetail: vi.fn(),
  transitionStatement: vi.fn(),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function page(items: StatementListItem[]) {
  return { items, total: items.length, limit: 10, offset: 0 }
}

/**
 * Harness mínimo no lugar da tabela: lista os extratos da API e, por linha,
 * os mesmos gatilhos que a antiga página do parceiro tinha ("Confirmar Pagamento" da lista
 * mobile, "Pagar" da tabela, "Aprovar", "Rejeitar", "Ver Detalhes").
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
          {statement.status === 'APPROVED' && (
            <>
              <button type="button" onClick={() => flow.openConfirmPayment(statement)}>
                Confirmar Pagamento
              </button>
              <button type="button" onClick={() => flow.openConfirmPayment(statement)}>
                Pagar
              </button>
            </>
          )}
          {statement.status === 'IN_REVIEW' && (
            <>
              <button
                type="button"
                disabled={flow.isTransitionPending}
                onClick={() => flow.openApprove(statement)}
              >
                Aprovar
              </button>
              <button
                type="button"
                disabled={flow.isTransitionPending}
                onClick={() => flow.openReject(statement)}
              >
                Rejeitar
              </button>
            </>
          )}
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

// A mesma fatura aparece na lista (mobile, "Confirmar Pagamento") e na tabela
// (desktop, "Pagar"); os dois abrem o mesmo modal.
async function openConfirmModal(entry: 'mobile' | 'desktop' = 'mobile') {
  const name = entry === 'mobile' ? 'Confirmar Pagamento' : 'Pagar'
  fireEvent.click(await screen.findByRole('button', { name }))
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
    expect(screen.queryByRole('button', { name: 'Confirmar Pagamento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pagar' })).toBeNull()
    expect(notify.success).toHaveBeenCalledWith('Fatura marcada como paga')
  })

  it('o "Pagar" da tabela também chama PATCH MARK_PAID', async () => {
    vi.mocked(listStatements).mockResolvedValue(page([approved]))
    vi.mocked(transitionStatement).mockResolvedValue({
      ...approved,
      status: 'PAID',
    } as unknown as StatementDetail)

    renderFlow()

    const modal = await openConfirmModal('desktop')
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'MARK_PAID',
        reason: undefined,
      }),
    )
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

    fireEvent.click(await screen.findByRole('button', { name: 'Rejeitar' }))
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

  it('Aprovar: confirma na modal e chama transitionStatement com APPROVE', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements).mockResolvedValue(page([inReview]))
    vi.mocked(transitionStatement).mockResolvedValue({} as StatementDetail)

    renderFlow()

    fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }))
    const heading = await screen.findByRole('heading', { name: 'Aprovar Fatura?' })
    const modal = heading.closest('div') as HTMLElement
    // Só abrir a modal não aprova nada.
    expect(transitionStatement).not.toHaveBeenCalled()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar Aprovação' }))

    await waitFor(() =>
      expect(transitionStatement).toHaveBeenCalledWith('statement-1', {
        action: 'APPROVE',
        reason: undefined,
      }),
    )
  })

  it('Rejeitar exige motivo: sem texto o botão fica desabilitado; com motivo envia REJECT', async () => {
    const inReview: StatementListItem = { ...approved, status: 'IN_REVIEW' }
    vi.mocked(listStatements).mockResolvedValue(page([inReview]))
    vi.mocked(transitionStatement).mockResolvedValue({} as StatementDetail)

    renderFlow()

    fireEvent.click(await screen.findByRole('button', { name: 'Rejeitar' }))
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
    expect(within(popover).getByText('Nota fiscal anexada com sucesso')).toBeInTheDocument()

    fireEvent.click(within(popover).getByRole('button', { name: 'Confirmar Pagamento' }))

    expect(await screen.findByRole('heading', { name: 'Confirmar pagamento?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Extrato de Agosto' })).toBeNull()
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
})
