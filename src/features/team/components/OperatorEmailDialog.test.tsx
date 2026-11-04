import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OperatorEmailDialog } from './OperatorEmailDialog'
import { updateOperator } from '../api/team-api'
import type { TeamMember } from '../types/team.types'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import { httpError } from '../../../lib/errors/factory'

vi.mock('../api/team-api', () => ({ updateOperator: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const member = (extra: Partial<TeamMember> = {}): TeamMember => ({
  id: 'u1',
  name: 'Ana',
  login: 'ana@loja.com',
  email: 'ana@loja.com',
  phone: null,
  profile: { name: 'PARTNER_OPERATOR', label: 'Operador' },
  active: true,
  appAccessEnabled: true,
  ...extra,
})

function renderDialog(m: TeamMember = member()) {
  const onClose = vi.fn()
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <OperatorEmailDialog establishmentId="est-1" member={m} onClose={onClose} />
    </QueryClientProvider>,
  )
  return { client, invalidate, onClose }
}

const field = () => screen.getByRole('textbox')
const submitButton = (name: string) => screen.getByRole('button', { name })

beforeEach(() => vi.resetAllMocks())

describe('OperatorEmailDialog (PP-732)', () => {
  it('com e-mail: título "Trocar e-mail"', () => {
    renderDialog()
    expect(screen.getByRole('dialog')).toHaveTextContent('Trocar e-mail')
  })

  it('sem e-mail: título "Cadastrar e-mail"', () => {
    renderDialog(member({ email: null }))
    expect(screen.getByRole('heading', { name: 'Cadastrar e-mail' })).toBeInTheDocument()
  })

  it('troca: envia { email } normalizado, avisa o pedido pendente e atualiza o detalhe', async () => {
    const updated = member({ pendingEmail: 'novo@loja.com' })
    vi.mocked(updateOperator).mockResolvedValue(updated)
    const user = userEvent.setup()
    const { client, invalidate, onClose } = renderDialog()
    await user.type(field(), '  Novo@Loja.com ')
    await user.click(submitButton('Trocar e-mail'))
    await waitFor(() =>
      expect(updateOperator).toHaveBeenCalledWith('est-1', 'u1', { email: 'novo@loja.com' }),
    )
    expect(notify.success).toHaveBeenCalledWith(
      'Troca de e-mail solicitada',
      'Pedido enviado para novo@loja.com. O operador continua entrando com ana@loja.com até confirmar.',
    )
    expect(client.getQueryData(queryKeys.team.detail('u1'))).toEqual(updated)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.team.lists() })
    expect(onClose).toHaveBeenCalled()
  })

  it('sem e-mail: grava direto e diz que passa a ser o e-mail de acesso', async () => {
    vi.mocked(updateOperator).mockResolvedValue(
      member({ email: 'ana@loja.com', pendingEmail: null }),
    )
    const user = userEvent.setup()
    renderDialog(member({ email: null }))
    await user.type(field(), 'ana@loja.com')
    await user.click(submitButton('Cadastrar e-mail'))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'E-mail cadastrado',
        'ana@loja.com passa a ser o e-mail de acesso do operador.',
      ),
    )
    expect(updateOperator).toHaveBeenCalledWith('est-1', 'u1', { email: 'ana@loja.com' })
  })

  it('o e-mail atual (sem caixa/espaços) fica bloqueado com a dica e não dispara PATCH', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(field(), '  ANA@loja.com ')
    expect(screen.getByText('É o e-mail atual')).toBeInTheDocument()
    expect(submitButton('Trocar e-mail')).toBeDisabled()
    await user.type(field(), '{Enter}')
    expect(updateOperator).not.toHaveBeenCalled()
  })

  it('e-mail inválido bloqueia o envio', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.type(field(), 'sem-arroba')
    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(submitButton('Trocar e-mail')).toBeDisabled()
  })

  it('409 EMAIL_TAKEN aparece no modal com o texto do dicionário, sem toast', async () => {
    vi.mocked(updateOperator).mockRejectedValue(
      httpError('team.update', 409, { technicalMessage: 'conflict', code: 'EMAIL_TAKEN' }),
    )
    const user = userEvent.setup()
    const { onClose } = renderDialog()
    await user.type(field(), 'outro@loja.com')
    await user.click(submitButton('Trocar e-mail'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este e-mail já está em uso por outra conta.',
    )
    expect(notify.error).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('409 EMAIL_CHANGE_UNAVAILABLE aparece no modal', async () => {
    vi.mocked(updateOperator).mockRejectedValue(
      httpError('team.update', 409, { technicalMessage: 'x', code: 'EMAIL_CHANGE_UNAVAILABLE' }),
    )
    const user = userEvent.setup()
    renderDialog()
    await user.type(field(), 'outro@loja.com')
    await user.click(submitButton('Trocar e-mail'))
    expect(await screen.findByRole('alert')).not.toHaveTextContent('EMAIL_CHANGE_UNAVAILABLE')
  })
})
