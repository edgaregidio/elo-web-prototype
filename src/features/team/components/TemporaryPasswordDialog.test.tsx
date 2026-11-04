import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TemporaryPasswordDialog } from './TemporaryPasswordDialog'
import { GenerateTemporaryPasswordDialog } from './GenerateTemporaryPasswordDialog'
import { temporaryOperatorPassword } from '../api/team-api'
import type { TeamMember } from '../types/team.types'
import { copySecret } from '../../users/copy-secret'
import { httpError } from '../../../lib/errors/factory'

vi.mock('../../../hooks/use-leave-guard', () => ({ useLeaveGuard: () => () => {} }))
vi.mock('../api/team-api', () => ({ temporaryOperatorPassword: vi.fn() }))
vi.mock('../../users/copy-secret', () => ({ copySecret: vi.fn() }))

const member: TeamMember = {
  id: 'u1',
  name: 'Ana',
  login: 'ana@loja.com',
  email: 'ana@loja.com',
  phone: null,
  profile: { name: 'PARTNER_OPERATOR', label: 'Operador' },
  active: true,
  appAccessEnabled: true,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(copySecret).mockResolvedValue(true)
})
afterEach(() => vi.useRealTimers())

describe('TemporaryPasswordDialog (PP-734)', () => {
  it('sem validade da API: "Válida por 2 horas" (cadastro)', () => {
    render(<TemporaryPasswordDialog email="ana@loja.com" password="Senha-1" onClose={vi.fn()} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('Válida por 2 horas')
    expect(screen.queryByTestId('countdown')).not.toBeInTheDocument()
  })

  it('com a validade da API: horário e contagem regressiva que anda e expira', () => {
    vi.useFakeTimers()
    render(
      <TemporaryPasswordDialog
        email="ana@loja.com"
        password="Senha-1"
        expiresAt="2030-01-01T12:00:00.000Z"
        expiresInSeconds={7200}
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByTestId('countdown')).toHaveTextContent('2 h 00 min 00 s')
    act(() => {
      vi.advanceTimersByTime(65_000)
    })
    expect(screen.getByTestId('countdown')).toHaveTextContent('1 h 58 min 55 s')
    act(() => {
      vi.advanceTimersByTime(7_200_000)
    })
    expect(screen.getByTestId('countdown')).toHaveTextContent('Esta senha expirou')
    // Senha vencida: Fechar não exige copiar nem marcar "anotei".
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeEnabled()
  })
})

describe('GenerateTemporaryPasswordDialog (PP-734)', () => {
  function renderGenerate() {
    const onClose = vi.fn()
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
      >
        <GenerateTemporaryPasswordDialog
          establishmentId="est-1"
          member={member}
          onClose={onClose}
        />
      </QueryClientProvider>,
    )
    return { onClose }
  }

  it('confirma antes ("a senha atual deixa de valer agora"), gera e mostra a senha uma vez com validade e Copiar', async () => {
    vi.mocked(temporaryOperatorPassword).mockResolvedValue({
      temporaryPassword: 'Temp-Gerada-7',
      expiresAt: '2030-01-01T12:00:00.000Z',
      expiresInSeconds: 7200,
    })
    const user = userEvent.setup()
    const { onClose } = renderGenerate()
    expect(screen.getByRole('dialog')).toHaveTextContent('A senha atual deixa de valer agora')
    expect(temporaryOperatorPassword).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    await waitFor(() => expect(temporaryOperatorPassword).toHaveBeenCalledWith('est-1', 'u1'))
    expect(await screen.findByTestId('temporary-password')).toHaveTextContent('Temp-Gerada-7')
    expect(screen.getByTestId('countdown')).toHaveTextContent('2 h')
    expect(screen.getByRole('dialog')).toHaveTextContent('ana@loja.com')

    const close = screen.getByRole('button', { name: 'Fechar' })
    expect(close).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(copySecret).toHaveBeenCalledWith('Temp-Gerada-7', expect.any(Object))
    await waitFor(() => expect(close).toBeEnabled())
    await user.click(close)
    expect(onClose).toHaveBeenCalled()
  })

  it('cancelar na confirmação não chama a API', async () => {
    const user = userEvent.setup()
    const { onClose } = renderGenerate()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalled()
    expect(temporaryOperatorPassword).not.toHaveBeenCalled()
  })

  it('409 (conta desativada) tem mensagem própria e nenhuma senha aparece', async () => {
    vi.mocked(temporaryOperatorPassword).mockRejectedValue(
      httpError('team.temporaryPassword', 409, {
        technicalMessage: 'USER_INACTIVE',
        code: 'USER_INACTIVE',
      }),
    )
    const user = userEvent.setup()
    renderGenerate()
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Reative a conta do operador antes de gerar uma senha temporária.',
    )
    expect(screen.queryByTestId('temporary-password')).not.toBeInTheDocument()
  })

  it('429 tem mensagem própria', async () => {
    vi.mocked(temporaryOperatorPassword).mockRejectedValue(
      httpError('team.temporaryPassword', 429, { technicalMessage: 'Throttler' }),
    )
    const user = userEvent.setup()
    renderGenerate()
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas senhas geradas em sequência')
  })
})
