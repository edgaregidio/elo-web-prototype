import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextType } from '../features/auth/context/auth-context'
import { testAuthValue } from '../test/renderWithProviders'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { LoginVoucher } from './LoginVoucher'

// `renderWithProviders` fixa `login` num no-op; aqui o `login` é o objeto do
// teste, então o contexto é montado à mão — a partir de `testAuthValue`, para
// um campo novo em `AuthContextType` não quebrar este teste.
function renderLogin(login: AuthContextType['login']) {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthContext.Provider value={{ ...testAuthValue(null), login }}>
        <Routes>
          <Route path="/login" element={<LoginVoucher />} />
          <Route path="/" element={<p>Página inicial</p>} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

function fillAndSubmit(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: /ENTRAR NO SISTEMA/ }))
}

describe('LoginVoucher', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sucesso: envia o e-mail como digitado (a API normaliza) e avisa o acesso', async () => {
    const login = vi.fn().mockResolvedValue('session')
    const success = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
    renderLogin(login)

    fillAndSubmit('  Teste.Central@Pagana.com.br ', 'segredo')

    await waitFor(() =>
      // PP-250: o e-mail é a credencial (`email`, não `login`). O campo é
      // `type="email"`, que já apara as pontas do valor (sanitização do
      // navegador); a caixa segue como digitada — quem a ignora é a API.
      expect(login).toHaveBeenCalledWith({
        email: 'Teste.Central@Pagana.com.br',
        password: 'segredo',
      }),
    )
    // Quem navega para `/` é o `LoginRoute`, quando a sessão autentica — não
    // esta tela; aqui o contexto de mentira nunca autentica.
    await waitFor(() => expect(success).toHaveBeenCalled())
  })

  it('401: mostra a mensagem de credencial inválida e fica no login', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(new ApiError({ message: 'A API respondeu com status 401', status: 401 }))
    const error = vi.spyOn(notify, 'error').mockImplementation(() => undefined as never)
    renderLogin(login)

    fillAndSubmit('a@b.com', 'errada')

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        'Falha ao entrar',
        'Verifique o e-mail e a senha informados.',
      ),
    )
    expect(screen.queryByText('Página inicial')).toBeNull()
  })

  it('erro que não é 401: mostra a mensagem genérica', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(new ApiError({ message: 'A API respondeu com status 500', status: 500 }))
    const error = vi.spyOn(notify, 'error').mockImplementation(() => undefined as never)
    renderLogin(login)

    fillAndSubmit('a@b.com', 'x')

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        'Falha ao entrar',
        'Não foi possível entrar. Tente novamente em instantes.',
      ),
    )
  })
})
