import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CancelOperatorPendingEmail } from './CancelOperatorPendingEmail'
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
  pendingEmail: 'novo@loja.com',
  phone: null,
  profile: { name: 'PARTNER_OPERATOR', label: 'Operador' },
  active: true,
  appAccessEnabled: true,
  ...extra,
})

function renderCancel(m = member()) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <CancelOperatorPendingEmail establishmentId="est-1" member={m} />
    </QueryClientProvider>,
  )
  return { client, invalidate }
}

beforeEach(() => vi.resetAllMocks())

describe('CancelOperatorPendingEmail (PP-732)', () => {
  it('sem troca pendente não mostra nada', () => {
    renderCancel(member({ pendingEmail: null }))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('confirma e envia só { cancelPendingEmail: true }; o detalhe reflete a remoção', async () => {
    const updated = member({ pendingEmail: null })
    vi.mocked(updateOperator).mockResolvedValue(updated)
    const user = userEvent.setup()
    const { client, invalidate } = renderCancel()
    await user.click(screen.getByRole('button', { name: 'Cancelar troca pendente' }))
    expect(updateOperator).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancelar troca' }))
    await waitFor(() =>
      expect(updateOperator).toHaveBeenCalledWith('est-1', 'u1', { cancelPendingEmail: true }),
    )
    await waitFor(() => expect(client.getQueryData(queryKeys.team.detail('u1'))).toEqual(updated))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.team.lists() })
    expect(notify.success).toHaveBeenCalledWith(
      'Troca de e-mail cancelada',
      expect.stringContaining('novo@loja.com'),
    )
  })

  it('"Voltar" não chama a API', async () => {
    const user = userEvent.setup()
    renderCancel()
    await user.click(screen.getByRole('button', { name: 'Cancelar troca pendente' }))
    await user.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(updateOperator).not.toHaveBeenCalled()
  })

  it('erro vira aviso com o texto do dicionário', async () => {
    vi.mocked(updateOperator).mockRejectedValue(
      httpError('team.update', 403, { technicalMessage: 'x', code: 'TARGET_NOT_OPERATOR' }),
    )
    const user = userEvent.setup()
    renderCancel()
    await user.click(screen.getByRole('button', { name: 'Cancelar troca pendente' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar troca' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível cancelar a troca',
        'Esta conta de usuário não é um operador do estabelecimento.',
      ),
    )
  })
})
