import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../routes'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { clearTokens } from '../features/auth/storage/token-storage'
import { notify } from '../components/@core/CustomToast'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

let confirmBody: unknown = null
const server = setupServer(
  http.post('*/auth/password-reset/confirm', async ({ request }) => {
    confirmBody = await request.json()
    return new HttpResponse(null, { status: 204 })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  confirmBody = null
  localStorage.clear()
  sessionStorage.clear()
  vi.clearAllMocks()
})
afterAll(() => server.close())

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <MainRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function preencher(nova: string, confirma: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Nova senha'), nova)
  await user.type(screen.getByLabelText('Confirmar nova senha'), confirma)
  await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
  return user
}

describe('/redefinir-senha/:token (PP-45 parte 2)', () => {
  it('sucesso: manda o token da URL, avisa e volta ao login', async () => {
    renderAt('/redefinir-senha/tok-A_b-9')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() =>
      expect(confirmBody).toEqual({ token: 'tok-A_b-9', newPassword: 'nova-senha-1', confirmPassword: 'nova-senha-1' }),
    )
    expect(notify.success).toHaveBeenCalledWith('Senha redefinida', 'Entre com a nova senha.')
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
  })

  it('valida localmente: curta e diferentes', async () => {
    renderAt('/redefinir-senha/t')
    await preencher('abc', 'abc')
    expect(screen.getByText('A senha precisa ter pelo menos 8 caracteres.')).toBeInTheDocument()
    expect(confirmBody).toBeNull()
  })

  it('confirmação diferente', async () => {
    renderAt('/redefinir-senha/t')
    await preencher('nova-senha-1', 'nova-senha-2')
    expect(screen.getByText('As senhas não conferem.')).toBeInTheDocument()
  })

  it('token inválido: mensagem e link para pedir outro', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json({ code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'x' }, { status: 400 }),
      ),
    )
    renderAt('/redefinir-senha/velho')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Este link expirou ou já foi usado.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pedir um novo link' })).toHaveAttribute('href', '/esqueci-senha')
  })

  it('PASSWORD_CONFIRMATION_MISMATCH da API vira mensagem no campo', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json({ code: 'PASSWORD_CONFIRMATION_MISMATCH', message: 'x' }, { status: 400 }),
      ),
    )
    renderAt('/redefinir-senha/t')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('As senhas não conferem.')).toBeInTheDocument()
  })

  it('não grava nada em storage', async () => {
    renderAt('/redefinir-senha/t')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(confirmBody).not.toBeNull())
    const persisted = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
    expect(persisted).not.toContain('nova-senha-1')
  })
})
