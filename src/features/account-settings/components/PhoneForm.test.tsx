import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PhoneForm } from './PhoneForm'
import { updateMeApi } from '../../auth/api/auth-api'
import { notify } from '../../../components/@core/CustomToast'
import { httpError } from '../../../lib/errors/factory'

const refreshProfile = vi.fn()
let currentUser: { name: string; phone?: string | null } = { name: 'Maria' }

vi.mock('../../auth/context/use-auth', () => ({
  useAuth: () => ({ user: currentUser, refreshProfile }),
}))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))
vi.mock('../../auth/api/auth-api', () => ({ updateMeApi: vi.fn() }))

function renderForm() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <PhoneForm />
    </QueryClientProvider>,
  )
}

const field = () => screen.getByLabelText('Celular com DDD')
const save = () => screen.getByRole('button', { name: 'Salvar telefone' })

beforeEach(() => {
  vi.resetAllMocks()
  currentUser = { name: 'Maria' }
  refreshProfile.mockResolvedValue(undefined)
  vi.mocked(updateMeApi).mockResolvedValue({} as never)
})

describe('PhoneForm (PP-747)', () => {
  it('aplica a máscara enquanto digita e envia E.164', async () => {
    renderForm()
    await userEvent.type(field(), '11987654321')
    expect(field()).toHaveValue('(11) 98765-4321')
    await userEvent.click(save())
    await waitFor(() => expect(updateMeApi).toHaveBeenCalledWith({ phone: '+5511987654321' }))
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Telefone alterado'))
    expect(refreshProfile).toHaveBeenCalled()
  })

  it('parte do telefone salvo, formatado', () => {
    currentUser = { name: 'Maria', phone: '+5511987654321' }
    renderForm()
    expect(field()).toHaveValue('(11) 98765-4321')
  })

  it('mostra o telefone salvo que chega depois da primeira renderização', () => {
    const { rerender } = renderForm()
    expect(field()).toHaveValue('')
    currentUser = { name: 'Maria', phone: '+5511987654321' }
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <PhoneForm />
      </QueryClientProvider>,
    )
    expect(field()).toHaveValue('(11) 98765-4321')
  })

  it('o que o operador digitou não é sobrescrito quando o perfil atualiza', async () => {
    const { rerender } = renderForm()
    await userEvent.type(field(), '11999998888')
    currentUser = { name: 'Maria', phone: '+5511987654321' }
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <PhoneForm />
      </QueryClientProvider>,
    )
    expect(field()).toHaveValue('(11) 99999-8888')
  })

  it.each([
    ['fixo', '1134567890'],
    ['DDD 0X', '01987654321'],
    ['10 dígitos', '1198765432'],
  ])('recusa %s no campo, sem chamar a API', async (_label, digits) => {
    renderForm()
    await userEvent.type(field(), digits)
    await userEvent.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um celular válido com DDD.')
    expect(updateMeApi).not.toHaveBeenCalled()
  })

  it('aceita colar com +55', async () => {
    renderForm()
    await userEvent.click(field())
    await userEvent.paste('+55 11 98765-4321')
    await userEvent.click(save())
    await waitFor(() => expect(updateMeApi).toHaveBeenCalledWith({ phone: '+5511987654321' }))
  })

  it('vazio sem telefone salvo é bloqueado', async () => {
    renderForm()
    await userEvent.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe um telefone para salvar.')
    expect(updateMeApi).not.toHaveBeenCalled()
  })

  it('vazio com telefone salvo só remove depois de confirmar', async () => {
    currentUser = { name: 'Maria', phone: '+5511987654321' }
    renderForm()
    await userEvent.clear(field())
    await userEvent.click(save())
    expect(await screen.findByRole('dialog')).toHaveTextContent('Remover telefone?')
    expect(updateMeApi).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Remover telefone' }))
    await waitFor(() => expect(updateMeApi).toHaveBeenCalledWith({ phone: null }))
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Telefone removido'))
  })

  it('cancelar a confirmação não envia nada', async () => {
    currentUser = { name: 'Maria', phone: '+5511987654321' }
    renderForm()
    await userEvent.clear(field())
    await userEvent.click(save())
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(updateMeApi).not.toHaveBeenCalled()
  })

  it('não envia nada quando o número é o mesmo já salvo', async () => {
    currentUser = { name: 'Maria', phone: '+5511987654321' }
    renderForm()
    await userEvent.click(save())
    expect(updateMeApi).not.toHaveBeenCalled()
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('400 da API aparece inline com o texto do dicionário, sem toast', async () => {
    vi.mocked(updateMeApi).mockRejectedValue(
      httpError('auth.updateMe', 400, { technicalMessage: 'phone must be a valid phone number' }),
    )
    renderForm()
    await userEvent.type(field(), '11987654321')
    await userEvent.click(save())
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('A API não aceitou esse telefone')
    expect(alert).not.toHaveTextContent('phone must be')
    expect(notify.success).not.toHaveBeenCalled()
    expect(refreshProfile).not.toHaveBeenCalled()
  })
})
