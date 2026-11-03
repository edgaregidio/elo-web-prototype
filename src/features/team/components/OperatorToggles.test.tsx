import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OperatorToggles } from './OperatorToggles'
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

function renderToggles(m: TeamMember = member()) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const view = render(
    <QueryClientProvider client={client}>
      <OperatorToggles establishmentId="est-1" member={m} />
    </QueryClientProvider>,
  )
  return { client, invalidate, ...view }
}

const accessSwitch = () => screen.getByRole('switch', { name: 'Acesso ao aplicativo móvel' })
const activeSwitch = () => screen.getByRole('switch', { name: 'Conta ativa' })

beforeEach(() => {
  vi.resetAllMocks()
})

describe('OperatorToggles (PP-729)', () => {
  it('o rótulo é "Acesso ao aplicativo móvel" e explica que não bloqueia o navegador', () => {
    renderToggles()
    expect(accessSwitch()).toBeInTheDocument()
    expect(screen.getByText(/Desligar não bloqueia o navegador/)).toBeInTheDocument()
    expect(screen.queryByText(/acesso ao app\b/i)).not.toBeInTheDocument()
  })

  it('reflete o DTO nos interruptores', () => {
    renderToggles(member({ active: false, appAccessEnabled: false }))
    expect(activeSwitch()).toHaveAttribute('aria-checked', 'false')
    expect(accessSwitch()).toHaveAttribute('aria-checked', 'false')
  })

  it('desativar a conta: confirma antes e envia só { active: false }', async () => {
    const updated = member({ active: false })
    vi.mocked(updateOperator).mockResolvedValue(updated)
    const user = userEvent.setup()
    const { client, invalidate } = renderToggles()
    await user.click(activeSwitch())
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Desativar a conta encerra as sessões do operador.')
    expect(updateOperator).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Desativar conta' }))
    await waitFor(() =>
      expect(updateOperator).toHaveBeenCalledWith('est-1', 'u1', { active: false }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(client.getQueryData(queryKeys.team.detail('u1'))).toEqual(updated)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.team.lists() })
  })

  it('acesso ao aplicativo móvel: confirma e envia só { appAccessEnabled: false }', async () => {
    vi.mocked(updateOperator).mockResolvedValue(member({ appAccessEnabled: false }))
    const user = userEvent.setup()
    renderToggles()
    await user.click(accessSwitch())
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Sem acesso ao aplicativo móvel o operador segue entrando pela web.',
    )
    await user.click(screen.getByRole('button', { name: 'Bloquear acesso' }))
    await waitFor(() =>
      expect(updateOperator).toHaveBeenCalledWith('est-1', 'u1', { appAccessEnabled: false }),
    )
  })

  it('religar também pede confirmação e envia true', async () => {
    vi.mocked(updateOperator).mockResolvedValue(member())
    const user = userEvent.setup()
    renderToggles(member({ active: false }))
    await user.click(activeSwitch())
    await user.click(screen.getByRole('button', { name: 'Reativar conta' }))
    await waitFor(() =>
      expect(updateOperator).toHaveBeenCalledWith('est-1', 'u1', { active: true }),
    )
  })

  it('cancelar não chama a API', async () => {
    const user = userEvent.setup()
    renderToggles()
    await user.click(activeSwitch())
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(updateOperator).not.toHaveBeenCalled()
  })

  it('erro: mantém o estado anterior e mostra a mensagem do dicionário, sem texto técnico', async () => {
    vi.mocked(updateOperator).mockRejectedValue(
      httpError('team.update', 403, {
        technicalMessage: 'Forbidden resource',
        code: 'TARGET_NOT_OPERATOR',
      }),
    )
    const user = userEvent.setup()
    renderToggles()
    await user.click(activeSwitch())
    await user.click(screen.getByRole('button', { name: 'Desativar conta' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Alterar operador',
        'Esta conta de usuário não é um operador do estabelecimento.',
      ),
    )
    expect(activeSwitch()).toHaveAttribute('aria-checked', 'true')
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('409 USER_VERSION_CONFLICT tem mensagem própria', async () => {
    vi.mocked(updateOperator).mockRejectedValue(
      httpError('team.update', 409, {
        technicalMessage: 'conflict',
        code: 'USER_VERSION_CONFLICT',
      }),
    )
    const user = userEvent.setup()
    renderToggles()
    await user.click(accessSwitch())
    await user.click(screen.getByRole('button', { name: 'Bloquear acesso' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(vi.mocked(notify.error).mock.calls[0]![1]).not.toMatch(/conflict/)
  })

  it('o interruptor fica desabilitado durante a mutation', async () => {
    let resolve: (m: TeamMember) => void = () => {}
    vi.mocked(updateOperator).mockReturnValue(new Promise<TeamMember>((r) => (resolve = r)))
    const user = userEvent.setup()
    renderToggles()
    await user.click(activeSwitch())
    await user.click(screen.getByRole('button', { name: 'Desativar conta' }))
    await waitFor(() => expect(activeSwitch()).toBeDisabled())
    expect(accessSwitch()).toBeDisabled()
    resolve(member({ active: false }))
    await waitFor(() => expect(activeSwitch()).toBeEnabled())
  })
})
