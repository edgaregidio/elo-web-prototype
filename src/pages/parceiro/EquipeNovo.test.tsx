import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EquipeNovo } from './EquipeNovo'
import { createOperator } from '../../features/team/api/team-api'
import { generateCandidatePassword } from '../../features/users/api/users-api'
import { copySecret } from '../../features/users/copy-secret'
import { notify } from '../../components/@core/CustomToast'
import { httpError } from '../../lib/errors/factory'

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: 'est-1' } }),
}))
vi.mock('../../hooks/use-leave-guard', () => ({ useLeaveGuard: () => () => {} }))
vi.mock('../../features/team/api/team-api', () => ({ createOperator: vi.fn() }))
vi.mock('../../features/users/api/users-api', () => ({ generateCandidatePassword: vi.fn() }))
vi.mock('../../features/users/copy-secret', () => ({ copySecret: vi.fn() }))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/parceiro/equipe/novo']}>
        <Routes>
          <Route path="/parceiro/equipe/novo" element={<EquipeNovo />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const created = { id: 'u9', name: 'Ana', email: 'ana@loja.com', login: 'ana@loja.com' }

async function fill(user: ReturnType<typeof userEvent.setup>, extra: { phone?: string } = {}) {
  await user.type(screen.getByLabelText('Nome'), '  Ana Lima ')
  await user.type(screen.getByLabelText('E-mail'), ' Ana@Loja.com ')
  if (extra.phone) await user.type(screen.getByLabelText(/Telefone/), extra.phone)
}
const submit = () => screen.getByRole('button', { name: 'Cadastrar operador' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(createOperator).mockResolvedValue(created as never)
  vi.mocked(generateCandidatePassword).mockResolvedValue({
    password: 'Gerada-Do-Servidor-9',
    minLength: 14,
  })
  vi.mocked(copySecret).mockResolvedValue(true)
})

describe('EquipeNovo (PP-647)', () => {
  it('botão desabilitado até o formulário ser válido', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(submit()).toBeDisabled()
    await fill(user)
    expect(submit()).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    await waitFor(() => expect(submit()).toBeEnabled())
  })

  it('modo temporária: envia a senha do gerador com temporaryPassword e login = email normalizado', async () => {
    const user = userEvent.setup()
    renderPage()
    await fill(user, { phone: '11987654321' })
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    await waitFor(() =>
      expect(screen.getByLabelText('Senha temporária')).toHaveValue('Gerada-Do-Servidor-9'),
    )
    await user.click(submit())
    await waitFor(() => expect(createOperator).toHaveBeenCalledTimes(1))
    expect(createOperator).toHaveBeenCalledWith('est-1', {
      name: 'Ana Lima',
      email: 'ana@loja.com',
      login: 'ana@loja.com',
      phone: '+5511987654321',
      password: 'Gerada-Do-Servidor-9',
      temporaryPassword: true,
    })
  })

  it('o candidato é editável e validado contra o minLength do servidor', async () => {
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    const field = await screen.findByDisplayValue('Gerada-Do-Servidor-9')
    await user.clear(field)
    await user.type(field, 'curta12345')
    expect(screen.getByRole('alert')).toHaveTextContent('pelo menos 14 caracteres')
    expect(submit()).toBeDisabled()
    await user.clear(field)
    await user.type(field, 'uma-senha-bem-maior-1')
    expect(submit()).toBeEnabled()
  })

  it('trocar para "Definir a senha" durante a geração: a resposta não escreve no campo do outro modo', async () => {
    let resolve!: (value: { password: string; minLength: number }) => void
    vi.mocked(generateCandidatePassword).mockReturnValue(new Promise((r) => (resolve = r)))
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
    await act(async () => {
      resolve({ password: 'Gerada-Do-Servidor-9', minLength: 14 })
    })
    expect(screen.getByLabelText('Senha')).toHaveValue('')
  })

  it('modo definida: envia a senha digitada, sem temporaryPassword, e vai ao detalhe', async () => {
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
    await user.type(screen.getByLabelText('Senha'), 'senha-definida-1')
    await user.click(submit())
    await waitFor(() => expect(createOperator).toHaveBeenCalledTimes(1))
    const body = vi.mocked(createOperator).mock.calls[0]![1]
    expect(body).toEqual({
      name: 'Ana Lima',
      email: 'ana@loja.com',
      login: 'ana@loja.com',
      password: 'senha-definida-1',
    })
    expect(body).not.toHaveProperty('phone')
    expect(await screen.findByTestId('where')).toHaveTextContent('/parceiro/equipe/u9')
    expect(generateCandidatePassword).not.toHaveBeenCalled()
  })

  it('modo definida: menos de 8 caracteres bloqueia', async () => {
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
    await user.type(screen.getByLabelText('Senha'), 'curta')
    expect(screen.getByRole('alert')).toHaveTextContent('pelo menos 8 caracteres')
    expect(submit()).toBeDisabled()
  })

  it.each(['1134567890', '01987654321', '1198765432'])(
    'telefone inválido (%s) bloqueia o envio',
    async (digits) => {
      const user = userEvent.setup()
      renderPage()
      await fill(user, { phone: digits })
      await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
      await user.type(screen.getByLabelText('Senha'), 'senha-definida-1')
      expect(screen.getByRole('alert')).toHaveTextContent('Informe um celular válido com DDD.')
      expect(submit()).toBeDisabled()
    },
  )

  it('e-mail inválido bloqueia o envio', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByLabelText('Nome'), 'Ana')
    await user.type(screen.getByLabelText('E-mail'), 'sem-arroba')
    await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
    await user.type(screen.getByLabelText('Senha'), 'senha-definida-1')
    expect(submit()).toBeDisabled()
  })

  it('após criar com senha temporária, o modal mostra e-mail, senha e validade; Copiar funciona; Fechar vai ao detalhe', async () => {
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    await screen.findByDisplayValue('Gerada-Do-Servidor-9')
    await user.click(submit())

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('ana@loja.com')
    expect(screen.getByTestId('temporary-password')).toHaveTextContent('Gerada-Do-Servidor-9')
    expect(dialog).toHaveTextContent('Válida por 2 horas')
    const close = screen.getByRole('button', { name: 'Fechar' })
    expect(close).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(copySecret).toHaveBeenCalledWith('Gerada-Do-Servidor-9', expect.any(Object))
    await waitFor(() => expect(close).toBeEnabled())
    await user.click(close)
    expect(await screen.findByTestId('where')).toHaveTextContent('/parceiro/equipe/u9')
  })

  it('se a cópia falha, dá para fechar marcando que a senha foi anotada', async () => {
    vi.mocked(copySecret).mockResolvedValue(false)
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }))
    await screen.findByDisplayValue('Gerada-Do-Servidor-9')
    await user.click(submit())
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /Anotei a senha/ }))
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeEnabled()
  })

  it('409 EMAIL_TAKEN aparece no formulário com o texto do dicionário, sem toast', async () => {
    vi.mocked(createOperator).mockRejectedValue(
      httpError('team.create', 409, { technicalMessage: 'conflict', code: 'EMAIL_TAKEN' }),
    )
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
    await user.type(screen.getByLabelText('Senha'), 'senha-definida-1')
    await user.click(submit())
    const alert = await screen.findByText(/e-mail/i, { selector: '[role="alert"]' })
    expect(alert).not.toHaveTextContent('conflict')
    expect(notify.error).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('409 sem código usa o texto de team.create (neutro)', async () => {
    vi.mocked(createOperator).mockRejectedValue(
      httpError('team.create', 409, { technicalMessage: 'PERMISSION_PREREQUISITE_MISSING' }),
    )
    const user = userEvent.setup()
    renderPage()
    await fill(user)
    await user.click(screen.getByRole('radio', { name: /Definir a senha/ }))
    await user.type(screen.getByLabelText('Senha'), 'senha-definida-1')
    await user.click(submit())
    expect(await screen.findByText(/conflito com os dados informados/)).toBeInTheDocument()
  })
})
