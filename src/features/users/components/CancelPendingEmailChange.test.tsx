import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
} from '../../../test/renderWithProviders'
import { CancelPendingEmailChange } from './CancelPendingEmailChange'
import { updateUser } from '../api/users-api'
import { ApiError } from '../../../lib/api/api-error'
import { SessionGoneError } from '../../../lib/api/api-client'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import type { User } from '../types/user.types'

vi.mock('../api/users-api', () => ({ updateUser: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

const account = (overrides: Partial<User> = {}): User => ({
  id: 'target-1',
  login: 'op@gav.com.br',
  name: 'Operador',
  email: 'op@gav.com.br',
  pendingEmail: null,
  roleId: 'r',
  role: 'PARTNER_OPERATOR',
  permissions: [],
  additionalPermissions: [],
  establishmentId: null,
  establishment: null,
  active: true,
  createdAt: '',
  updatedAt: '',
  version: 5,
  ...overrides,
})

function renderCancel({
  userId = 'target-1',
  signedInId = 'admin-1',
  refreshProfile = vi.fn(async () => {}),
  onBeforeApply = vi.fn(),
  queryClient = createTestQueryClient(),
  inactive = false,
} = {}) {
  renderWithProviders(
    <CancelPendingEmailChange
      userId={userId}
      pendingEmail="novo@gav.com.br"
      version={() => 4}
      onBeforeApply={onBeforeApply}
      inactive={inactive}
    />,
    {
      user: paganaUser({ id: signedInId, permissions: ['canManageUsers'] }),
      auth: { refreshProfile },
      queryClient,
    },
  )
  return { refreshProfile, onBeforeApply, queryClient }
}

async function confirmCancel() {
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar troca' }))
  const dialog = await screen.findByRole('dialog', { name: 'Cancelar a troca de e-mail?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(updateUser).mockReset()
})

describe('CancelPendingEmailChange (PP-250)', () => {
  it('sucesso: a página atualiza a referência ANTES de a conta entrar no cache', async () => {
    const cancelled = account({ pendingEmail: null, version: 5 })
    vi.mocked(updateUser).mockResolvedValueOnce(cancelled)
    const queryClient = createTestQueryClient()
    const cacheAtCallback: unknown[] = []
    const onBeforeApply = vi.fn(() => {
      cacheAtCallback.push(queryClient.getQueryData(queryKeys.users.detail('target-1')))
    })
    renderCancel({ onBeforeApply, queryClient })
    await confirmCancel()

    await waitFor(() => expect(onBeforeApply).toHaveBeenCalledWith(cancelled))
    expect(cacheAtCallback).toEqual([undefined])
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.users.detail('target-1'))).toEqual(cancelled),
    )
    expect(vi.mocked(updateUser).mock.calls[0]).toEqual([
      'target-1',
      { cancelPendingEmail: true, version: 4 },
    ])
  })

  it('a conta é a do próprio usuário logado: relê o perfil (o aviso do topo solta a troca)', async () => {
    vi.mocked(updateUser).mockResolvedValueOnce(account({ id: 'me-1' }))
    const { refreshProfile } = renderCancel({ userId: 'me-1', signedInId: 'me-1' })
    await confirmCancel()

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(refreshProfile).toHaveBeenCalledTimes(1)
  })

  it('a conta é de outra pessoa: não relê o perfil de quem está logado', async () => {
    vi.mocked(updateUser).mockResolvedValueOnce(account())
    const { refreshProfile } = renderCancel()
    await confirmCancel()

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(refreshProfile).not.toHaveBeenCalled()
  })

  it('a troca já tinha sido confirmada (200 sem efeito): diz que o e-mail novo já vale, não "cancelada"', async () => {
    // Confirmar não move a `version`: o cancelamento com a versão da tela
    // passa, sem nada pendente, e a resposta traz o e-mail novo como atual.
    vi.mocked(updateUser).mockResolvedValueOnce(
      account({ email: 'novo@gav.com.br', pendingEmail: null, version: 4 }),
    )
    renderCancel()
    await confirmCancel()

    await waitFor(() =>
      expect(notify.info).toHaveBeenCalledWith(
        'A troca já tinha sido confirmada',
        'novo@gav.com.br é o e-mail de entrada.',
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('cancelada de fato (o e-mail atual segue o de antes): o aviso de cancelamento', async () => {
    vi.mocked(updateUser).mockResolvedValueOnce(account({ pendingEmail: null }))
    renderCancel()
    await confirmCancel()

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Troca de e-mail cancelada', expect.any(String)),
    )
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('conta INATIVA: o diálogo e o toast não falam de link enviado (sai só na reativação)', async () => {
    vi.mocked(updateUser).mockResolvedValueOnce(account({ pendingEmail: null, active: false }))
    renderCancel({ inactive: true })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar troca' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar a troca de e-mail?' })
    expect(dialog).toHaveTextContent('nenhum link será enviado na reativação')
    expect(dialog).not.toHaveTextContent('já enviado')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar troca' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Troca de e-mail cancelada',
        expect.stringContaining('nenhum link será enviado na reativação'),
      ),
    )
    expect(vi.mocked(notify.success).mock.calls[0][1]).not.toContain('link enviado')
  })

  it('resposta perdida na própria conta: relê também o perfil', async () => {
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
    const { refreshProfile } = renderCancel({ userId: 'me-1', signedInId: 'me-1' })
    await confirmCancel()

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(refreshProfile).toHaveBeenCalledTimes(1)
  })

  it('resposta perdida na conta de outra pessoa: não relê o perfil de quem está logado', async () => {
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
    const { refreshProfile } = renderCancel()
    await confirmCancel()

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(refreshProfile).not.toHaveBeenCalled()
  })

  it('fim de sessão: nenhum toast de erro por cima do aviso do login', async () => {
    vi.mocked(updateUser).mockRejectedValueOnce(new SessionGoneError())
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderCancel({ queryClient })
    await confirmCancel()

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(notify.error).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('resposta perdida (timeout): avisa e relê a conta, que pode ter perdido a troca', async () => {
    vi.mocked(updateUser).mockRejectedValueOnce(new ApiError({ message: 'timeout' }))
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderCancel({ queryClient })
    await confirmCancel()

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível cancelar a troca',
        expect.any(String),
      ),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.users.detail('target-1') })
  })

  it('recusa comum (400): avisa e não relê', async () => {
    vi.mocked(updateUser).mockRejectedValueOnce(
      new ApiError({
        op: 'user.update',
        status: 400,
        userMessage: 'x',
        technicalMessage: 'bad request',
      }),
    )
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderCancel({ queryClient })
    await confirmCancel()

    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(invalidate).not.toHaveBeenCalled()
  })
})
