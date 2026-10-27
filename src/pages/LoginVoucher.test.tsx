import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextType } from '../features/auth/context/auth-context'
import { testAuthValue } from '../test/renderWithProviders'
import { notify } from '../components/@core/CustomToast'
import { ApiError } from '../lib/api/api-error'
import { LoginVoucher } from './LoginVoucher'
import { PASSWORD_MESSAGES } from '../features/auth/password-rules'
import { SESSION_END_NOTICES } from '../features/auth/session-end-notices'
import {
  clearTokens,
  pushSessionEndNotice,
  takeSessionEndNotices,
} from '../features/auth/storage/token-store'

// `renderWithProviders` fixa `login` num no-op; aqui o `login` é o objeto do
// teste, então o contexto é montado à mão — a partir de `testAuthValue`, para
// um campo novo em `AuthContextType` não quebrar este teste.
function renderLogin(login: AuthContextType['login'], overrides: Partial<AuthContextType> = {}) {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthContext.Provider value={{ ...testAuthValue(null), login, ...overrides }}>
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
      // PP-250: o e-mail é a credencial (`email`, não `login`). A tela apara
      // as pontas (o campo é `type="text"`); a caixa segue como digitada —
      // quem a ignora é a API.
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

describe('LoginVoucher — avisos de fim de sessão (PP-556)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  const notices = () => screen.queryAllByRole('status').map((el) => el.textContent)

  it('mostra cada aviso da fila com título e texto e o retira dela', () => {
    clearTokens('expired')
    renderLogin(vi.fn())

    const [notice] = screen.getAllByRole('status')
    expect(within(notice).getByText('Sessão encerrada')).toBeInTheDocument()
    expect(within(notice).getByText('Sua sessão expirou. Entre novamente.')).toBeInTheDocument()
    expect(takeSessionEndNotices()).toEqual([])
  })

  it('troca de senha aceita: "Senha alterada"', () => {
    clearTokens('password_changed')
    renderLogin(vi.fn())
    expect(screen.getByText('Senha alterada')).toBeInTheDocument()
    expect(screen.getByText(PASSWORD_MESSAGES.alreadyChanged)).toBeInTheDocument()
  })

  it('troca obrigatória (PASSWORD_CHANGE_REQUIRED): "Nova senha necessária"', () => {
    pushSessionEndNotice(SESSION_END_NOTICES.password_change_required)
    renderLogin(vi.fn())
    expect(screen.getByText('Nova senha necessária')).toBeInTheDocument()
    expect(screen.getByText('É preciso definir uma nova senha para continuar.')).toBeInTheDocument()
  })

  it('logout voluntário: nenhum aviso', () => {
    clearTokens('logout')
    renderLogin(vi.fn())
    expect(screen.queryAllByRole('status')).toEqual([])
  })

  it('dois fins seguidos: dois avisos, cada um com o seu fechar', () => {
    clearTokens('session_revoked')
    clearTokens('password_changed')
    renderLogin(vi.fn())

    expect(screen.getAllByRole('status')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso: Senha alterada' }))
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByText(PASSWORD_MESSAGES.sessionRevoked)).toBeInTheDocument()
  })

  it('o mesmo motivo duas vezes vira um aviso; no máximo 3', () => {
    clearTokens('expired')
    clearTokens('expired')
    clearTokens('session_revoked')
    clearTokens('password_changed')
    clearTokens('deactivated')
    renderLogin(vi.fn())

    expect(screen.getAllByRole('status')).toHaveLength(3)
    // O mais antigo (expirou) saiu.
    expect(screen.queryByText(PASSWORD_MESSAGES.sessionExpired)).toBeNull()
  })

  it('o aviso atual do provider vem primeiro, sem repetir o igual da fila', () => {
    clearTokens('password_changed')
    clearTokens('expired')
    renderLogin(vi.fn(), { sessionNotice: PASSWORD_MESSAGES.sessionExpired })

    expect(notices()).toEqual([
      `Sessão encerrada${PASSWORD_MESSAGES.sessionExpired}`,
      `Senha alterada${PASSWORD_MESSAGES.alreadyChanged}`,
    ])
  })

  it('fechar o aviso atual chama o provider e não deixa o igual da fila reaparecer', () => {
    clearTokens('expired')
    const dismissRestoreNotice = vi.fn()
    const view = renderLogin(vi.fn(), {
      sessionNotice: PASSWORD_MESSAGES.sessionExpired,
      dismissRestoreNotice,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso: Sessão encerrada' }))
    expect(dismissRestoreNotice).toHaveBeenCalledTimes(1)
    // O provider limpou o aviso atual.
    view.rerender(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={{ ...testAuthValue(null), login: vi.fn() }}>
          <LoginVoucher />
        </AuthContext.Provider>
      </MemoryRouter>,
    )
    expect(screen.queryAllByRole('status')).toEqual([])
  })

  it('restauração sem confirmação: o aviso atual mantém o "Tentar de novo"', () => {
    const retrySessionRestore = vi.fn()
    renderLogin(vi.fn(), {
      sessionNotice: PASSWORD_MESSAGES.sessionUnconfirmed,
      restoreFailed: true,
      retrySessionRestore,
    })

    const [notice] = screen.getAllByRole('status')
    fireEvent.click(within(notice).getByRole('button', { name: 'Tentar de novo' }))
    expect(retrySessionRestore).toHaveBeenCalledTimes(1)
  })

  it('aviso que chega com o login aberto aparece na hora', () => {
    renderLogin(vi.fn())
    expect(screen.queryAllByRole('status')).toEqual([])

    act(() => clearTokens('session_revoked'))
    expect(screen.getByText(PASSWORD_MESSAGES.sessionRevoked)).toBeInTheDocument()
    expect(takeSessionEndNotices()).toEqual([])
  })

  it('reload: o aviso ainda não mostrado sobrevive; depois de mostrado, não volta', () => {
    clearTokens('expired')
    // A aba recarregou antes de o login montar: a fila está no sessionStorage.
    const first = renderLogin(vi.fn())
    expect(screen.getByText(PASSWORD_MESSAGES.sessionExpired)).toBeInTheDocument()
    first.unmount()

    // Reload depois de mostrado: nada a mostrar.
    renderLogin(vi.fn())
    expect(screen.queryAllByRole('status')).toEqual([])
  })

  it('entrar limpa os avisos já mostrados', async () => {
    clearTokens('expired')
    const login = vi.fn().mockResolvedValue('session')
    vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
    renderLogin(login)
    expect(screen.getAllByRole('status')).toHaveLength(1)

    fillAndSubmit('a@b.com', 'segredo')
    await waitFor(() => expect(login).toHaveBeenCalled())
    expect(screen.queryAllByRole('status')).toEqual([])
  })
})
