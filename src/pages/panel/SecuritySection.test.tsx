import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../../routes'
import { AuthProvider } from '../../features/auth/context/AuthContext'
import { clearTokens, saveTokens } from '../../features/auth/storage/token-store'
import { getTokens } from '../../test/stored-tokens'
import { notify } from '../../components/@core/CustomToast'

const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

// Mesmo token expirado usado em AuthIntegration.test.tsx (iat/exp no passado).
const MOCK_EXPIRED_ACCESS_TOKEN = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
  JSON.stringify({
    sub: 'user-123',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    tokenVersion: 0,
    iat: 1000000000,
    exp: 1000000010,
  }),
).replace(/=+$/, '')}.signature`

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const server = setupServer(
  http.get('*/auth/me', () =>
    HttpResponse.json({
      id: 'user-123',
      permissions: [],
      memberships: [{ company: { id: 'c', name: 'C' }, allUnits: true, units: [] }],
    }),
  ),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  vi.clearAllMocks()
})
afterAll(() => server.close())

function renderPanel(path = '/meu-painel/seguranca') {
  saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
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

/** Abre o wizard e avança do passo 1 (senha atual) pro passo 2. */
async function avancarParaNovaSenha(atual: string) {
  const user = userEvent.setup()
  await screen.findByRole('heading', { name: 'Meu painel' })
  await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
  await user.type(screen.getByLabelText('Senha atual'), atual)
  await user.click(screen.getByRole('button', { name: 'Continuar' }))
  return user
}

/** Os 3 passos completos: atual → nova + confirmação → confirma. */
async function preencher(atual: string, nova: string, confirma: string) {
  const user = await avancarParaNovaSenha(atual)
  await user.type(screen.getByLabelText('Nova senha'), nova)
  await user.type(screen.getByLabelText('Confirmar nova senha'), confirma)
  await user.click(screen.getByRole('button', { name: 'Confirmar nova senha' }))
  return user
}

describe('/conta → /meu-painel/seguranca (PP-258 redireciona o endereço antigo da PP-45)', () => {
  it('/conta redireciona para o painel, na seção Segurança', async () => {
    renderPanel('/conta')
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Senha', level: 2 })).toBeInTheDocument()
  })

  it('/conta/ (barra no fim) redireciona do mesmo jeito', async () => {
    renderPanel('/conta/')
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
  })
})

describe('/meu-painel/seguranca (PP-45/PP-258)', () => {
  it('sem vínculo fora do painel: a tela explicativa sem "Voltar" (cairia nela mesma)', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] }),
      ),
    )
    renderPanel('/vouchers')
    expect(await screen.findByRole('heading', { name: 'Conta sem vínculo' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Voltar' })).toBeNull()
  })

  it('sem vínculo no painel, "Voltar" aparece', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] }),
      ),
    )
    renderPanel()
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Voltar' })).toBeInTheDocument()
  })

  it('/auth/me "sem vínculo" segura a entrada: o painel já abre na moldura enxuta, com "Voltar"', async () => {
    let releaseMe: () => void = () => {}
    server.use(
      http.get('*/auth/me', async () => {
        await new Promise<void>((resolve) => {
          releaseMe = resolve
        })
        return HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] })
      }),
    )
    renderPanel()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('heading', { name: 'Meu painel' })).toBeNull()
    releaseMe()
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar' })).toBeInTheDocument()
  })

  it('foco vai pro primeiro campo de cada passo (acessibilidade, PP-258)', async () => {
    renderPanel()
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Meu painel' })
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
    expect(screen.getByLabelText('Senha atual')).toHaveFocus()

    await user.type(screen.getByLabelText('Senha atual'), 'atual-1234')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText('Nova senha')).toHaveFocus()
  })

  it('senha atual vazia: erro local, sem requisição', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change))
    renderPanel()
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Meu painel' })
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Informe a senha atual.')).toBeInTheDocument()
    expect(change).not.toHaveBeenCalled()
    // Não avançou: os campos do passo 2 não existem ainda.
    expect(screen.queryByLabelText('Nova senha')).toBeNull()
  })

  it('dois envios no mesmo tick geram uma troca só', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change))
    renderPanel()
    const user = await avancarParaNovaSenha('atual-1234')
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    const button = screen.getByRole('button', { name: 'Confirmar nova senha' })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Senha alterada'))
    expect(change).toHaveBeenCalledTimes(1)
  })

  it('offline, a troca não fica pausada: sai e a falha aparece', async () => {
    server.use(http.post('*/auth/change-password', () => HttpResponse.error()))
    renderPanel()
    onlineManager.setOnline(false)
    try {
      await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Alterar senha',
          'Não foi possível alterar a senha. Tente novamente em instantes.',
        ),
      )
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('senha atual errada mostra erro no campo (de volta ao passo 1) e mantém a sessão', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ code: 'CURRENT_PASSWORD_INVALID', message: 'x' }, { status: 401 }),
      ),
    )
    renderPanel()
    await preencher('errada-123', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Senha atual incorreta.')).toBeInTheDocument()
    expect(getTokens()?.refreshToken).toBe('r1')
    // Voltou pro passo 1: o campo de senha atual está visível de novo.
    expect(screen.getByLabelText('Senha atual')).toBeInTheDocument()
  })

  it.each([400, 422])(
    '%i de validação sem código: mensagem traduzida no campo (passo 2), nunca o texto cru',
    async (status) => {
      server.use(
        http.post('*/auth/change-password', () =>
          HttpResponse.json(
            {
              statusCode: status,
              message: ['newPassword must be shorter than or equal to 72 characters'],
              error: 'x',
            },
            { status },
          ),
        ),
      )
      renderPanel()
      await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'A senha não foi aceita. Confira as regras e tente de novo.',
      )
      expect(screen.queryByText(/must be shorter/)).toBeNull()
      expect(notify.error).not.toHaveBeenCalled()
      // Ainda no passo 2: o campo de nova senha continua visível.
      expect(screen.getByLabelText('Nova senha')).toBeInTheDocument()
    },
  )

  it('sucesso grava o par novo, avisa e mostra a tela de sucesso', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' }),
      ),
    )
    renderPanel()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))
    expect(notify.success).toHaveBeenCalledWith('Senha alterada')
    expect(await screen.findByRole('heading', { name: 'Senha alterada' })).toBeInTheDocument()
    expect(
      screen.getByText(/esta sessão continua normalmente/i, { exact: false }),
    ).toBeInTheDocument()
  })

  it('valida localmente: nova igual à atual', async () => {
    renderPanel()
    await preencher('mesma-senha', 'mesma-senha', 'mesma-senha')
    expect(screen.getByText('A nova senha precisa ser diferente da atual.')).toBeInTheDocument()
  })

  it('valida localmente: nova senha curta demais bloqueia o envio, sem requisição', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change))
    renderPanel()
    await preencher('atual-1234', 'curta', 'curta')
    expect(screen.getByText('A senha precisa ter pelo menos 8 caracteres.')).toBeInTheDocument()
    expect(change).not.toHaveBeenCalled()
    // Não avançou: ainda no passo 2, o próprio campo continua visível.
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument()
  })

  it('valida localmente: confirmação diferente da nova senha bloqueia o envio, sem requisição', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change))
    renderPanel()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-diferente')
    expect(await screen.findByText('As senhas não conferem.')).toBeInTheDocument()
    expect(change).not.toHaveBeenCalled()
  })

  it('401 sem código com refresh recusado desloga com o aviso só no login, sem toast nem erro no campo', async () => {
    const refresh = vi.fn(() => new HttpResponse(null, { status: 401 }))
    server.use(
      http.post('*/auth/change-password', () => new HttpResponse(null, { status: 401 })),
      http.post('*/auth/refresh', refresh),
    )
    renderPanel()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(getTokens()).toBeNull())
    expect(screen.queryByText('Senha atual incorreta.')).not.toBeInTheDocument()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    expect(screen.getByText('Sua sessão expirou. Entre novamente.')).toBeInTheDocument()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('access token vencido (sessão ociosa) é renovado sozinho antes de trocar a senha', async () => {
    server.use(
      http.post('*/auth/refresh', () =>
        HttpResponse.json({ accessToken: ACCESS, refreshToken: 'refresh-renovado' }),
      ),
      http.post('*/auth/change-password', ({ request }) => {
        const authHeader = request.headers.get('Authorization')
        if (authHeader !== `Bearer ${ACCESS}`) {
          return new HttpResponse(null, { status: 401 })
        }
        return HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-pos-troca' })
      }),
    )
    renderPanel()
    await screen.findByRole('heading', { name: 'Meu painel' })
    // Simula os 15 min de ociosidade: o access token guardado vence enquanto
    // o refresh token (dias de validade) continua bom.
    saveTokens({ accessToken: MOCK_EXPIRED_ACCESS_TOKEN, refreshToken: 'r1' })

    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')

    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Senha alterada'))
    expect(getTokens()?.refreshToken).toBe('r-pos-troca')
  })

  it('access token vencido cujo refresh também falha desloga com aviso de sessão expirada', async () => {
    server.use(
      http.post('*/auth/refresh', () => new HttpResponse(null, { status: 401 })),
      http.post('*/auth/change-password', () => new HttpResponse(null, { status: 401 })),
    )
    renderPanel()
    await screen.findByRole('heading', { name: 'Meu painel' })
    saveTokens({ accessToken: MOCK_EXPIRED_ACCESS_TOKEN, refreshToken: 'r1' })

    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')

    await waitFor(() => expect(getTokens()).toBeNull())
    expect(await screen.findByText('Sua sessão expirou. Entre novamente.')).toBeInTheDocument()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('401 com code desconhecido é a sessão: renova, tenta uma vez mais e, recusado de novo, desloga com o aviso', async () => {
    const change = vi.fn(() =>
      HttpResponse.json({ code: 'ALGUM_CODIGO_NOVO', message: 'x' }, { status: 401 }),
    )
    const refresh = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change), http.post('*/auth/refresh', refresh))
    renderPanel()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Sua sessão expirou. Entre novamente.')).toBeInTheDocument()
    expect(change).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(getTokens()).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('troca aceita com par inválido: login com o aviso de que a senha já mudou', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: 'nao-e-jwt', refreshToken: 'r2' }),
      ),
    )
    renderPanel()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Senha alterada. Entre com a nova senha.')).toBeInTheDocument()
    expect(getTokens()).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })
})
