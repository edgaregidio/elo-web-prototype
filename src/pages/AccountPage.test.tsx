import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../routes'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { clearTokens, getTokens, saveTokens } from '../features/auth/storage/token-storage'
import { notify } from '../components/@core/CustomToast'

const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const server = setupServer(
  http.get('*/auth/me', () =>
    HttpResponse.json({ id: 'user-123', permissions: [], memberships: [{ company: { id: 'c', name: 'C' }, allUnits: true, units: [] }] }),
  ),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  vi.clearAllMocks()
})
afterAll(() => server.close())

function renderConta() {
  saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/conta']}>
        <AuthProvider>
          <MainRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function preencher(atual: string, nova: string, confirma: string) {
  const user = userEvent.setup()
  await screen.findByRole('heading', { name: 'Minha conta' })
  await user.type(screen.getByLabelText('Senha atual'), atual)
  await user.type(screen.getByLabelText('Nova senha'), nova)
  await user.type(screen.getByLabelText('Confirmar nova senha'), confirma)
  await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
}

describe('/conta (PP-45)', () => {
  it('senha atual errada mostra erro no campo e mantém a sessão', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ code: 'CURRENT_PASSWORD_INVALID', message: 'x' }, { status: 401 }),
      ),
    )
    renderConta()
    await preencher('errada-123', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Senha atual incorreta.')).toBeInTheDocument()
    expect(getTokens()?.refreshToken).toBe('r1')
    expect(screen.getByRole('heading', { name: 'Minha conta' })).toBeInTheDocument()
  })

  it('sucesso grava o par novo e avisa', async () => {
    server.use(
      http.post('*/auth/change-password', () => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' })),
    )
    renderConta()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))
    expect(notify.success).toHaveBeenCalledWith('Senha alterada')
  })

  it('valida localmente: nova igual à atual', async () => {
    renderConta()
    await preencher('mesma-senha', 'mesma-senha', 'mesma-senha')
    expect(screen.getByText('A nova senha precisa ser diferente da atual.')).toBeInTheDocument()
  })

  it('401 sem código (sessão vencida) desloga com aviso, sem erro no campo', async () => {
    server.use(http.post('*/auth/change-password', () => new HttpResponse(null, { status: 401 })))
    renderConta()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(getTokens()).toBeNull())
    expect(notify.error).toHaveBeenCalledWith('Alterar senha', 'Sua sessão expirou. Entre novamente.')
    expect(screen.queryByText('Senha atual incorreta.')).not.toBeInTheDocument()
  })
})
