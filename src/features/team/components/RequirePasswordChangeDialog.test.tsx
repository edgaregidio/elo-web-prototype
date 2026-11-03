import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RequirePasswordChangeDialog } from './RequirePasswordChangeDialog'
import { resetOperatorPassword } from '../api/team-api'
import type { TeamMember } from '../types/team.types'
import { notify } from '../../../components/@core/CustomToast'
import { httpError } from '../../../lib/errors/factory'

vi.mock('../api/team-api', () => ({ resetOperatorPassword: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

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

function renderDialog() {
  const onClose = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <RequirePasswordChangeDialog establishmentId="est-1" member={member} onClose={onClose} />
    </QueryClientProvider>,
  )
  return { onClose }
}

beforeEach(() => vi.resetAllMocks())

describe('RequirePasswordChangeDialog (PP-734)', () => {
  it('explica que a senha atual vale até o próximo login e só chama a API ao confirmar', async () => {
    const user = userEvent.setup()
    renderDialog()
    expect(screen.getByRole('dialog')).toHaveTextContent('continua válida até o próximo login')
    expect(resetOperatorPassword).not.toHaveBeenCalled()

    vi.mocked(resetOperatorPassword).mockResolvedValue(undefined)
    await user.click(screen.getByRole('button', { name: 'Exigir nova senha' }))
    await waitFor(() => expect(resetOperatorPassword).toHaveBeenCalledWith('est-1', 'u1'))
    expect(notify.success).toHaveBeenCalledWith(
      'Nova senha exigida',
      expect.stringContaining('próximo login'),
    )
  })

  it('cancelar fecha sem chamar a API', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalled()
    expect(resetOperatorPassword).not.toHaveBeenCalled()
  })

  it('409 (senha atual já é temporária) tem mensagem própria, inline e sem toast', async () => {
    vi.mocked(resetOperatorPassword).mockRejectedValue(
      httpError('team.resetPassword', 409, {
        technicalMessage: 'TEMPORARY_PASSWORD_PENDING',
        code: 'TEMPORARY_PASSWORD_PENDING',
      }),
    )
    const user = userEvent.setup()
    const { onClose } = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Exigir nova senha' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('A senha atual deste operador é temporária')
    expect(alert).not.toHaveTextContent('TEMPORARY_PASSWORD_PENDING')
    expect(notify.error).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})
