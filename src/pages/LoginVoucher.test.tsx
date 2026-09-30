import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../features/auth/context/auth-context'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { LoginVoucher } from './LoginVoucher'

type Credentials = { login: string; password: string }

// `renderWithProviders` fixa `login` num no-op; aqui o `login` é o objeto do
// teste, então o contexto é montado à mão.
function renderLogin(login: (credentials: Credentials) => Promise<void>) {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthContext.Provider
        value={{
          user: null,
          isAuthenticated: false,
          isInitializing: false,
          isLoggingIn: false,
          loginError: null,
          noActiveMembership: false,
          login,
          logout: () => {},
        }}
      >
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

  it('sucesso: envia o login aparado e em minúsculas e navega para a página inicial', async () => {
    const login = vi.fn().mockResolvedValue(undefined)
    const success = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
    renderLogin(login)

    fillAndSubmit('  Teste.Central@Pagana.com.br ', 'segredo')

    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({
        login: 'teste.central@pagana.com.br',
        password: 'segredo',
      }),
    )
    expect(await screen.findByText('Página inicial')).toBeInTheDocument()
    expect(success).toHaveBeenCalled()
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
