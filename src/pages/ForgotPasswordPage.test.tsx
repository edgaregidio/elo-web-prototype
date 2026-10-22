import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../routes'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { clearTokens, saveTokens } from '../features/auth/storage/token-store'
import { reportApiUnavailable } from '../lib/api/api-events'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('../lib/api/api-events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/api-events')>()),
  reportApiUnavailable: vi.fn(),
}))

// Mesmo token válido usado em SecuritySection.test.tsx (exp em 9999999999).
const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

let requests: unknown[] = []
const ACCEPTED = 'Se a conta existir, enviaremos um link para o e-mail cadastrado.'

const server = setupServer(
  http.post('*/auth/password-reset/request', async ({ request }) => {
    requests.push(await request.json())
    return HttpResponse.json({ message: ACCEPTED, expiresInMinutes: 30 }, { status: 202 })
  }),
  http.get('*/auth/me', () => HttpResponse.json({ id: 'user-123', permissions: [] })),
  // O catálogo de permissões (PP-98): `RequireMembership`/`PublicOnlyRoute`
  // esperam ele carregar antes de decidir pra onde ir.
  http.get('*/permissions', () => HttpResponse.json([])),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  requests = []
  vi.clearAllMocks()
})
afterAll(() => server.close())

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>
}

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <MainRoutes />
          <LocationProbe />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

// A mensagem da resposta 202 é a que a tela mostra, com a validade do link.
const NEUTRAL = `${ACCEPTED} O link vale por 30 minutos.`

describe('/esqueci-senha (PP-45 parte 2)', () => {
  it.each([['/esqueci-senha'], ['/login']])(
    'o campo (%s) é "E-mail" de verdade (PP-250: o e-mail é a credencial)',
    async (path) => {
      renderAt(path)
      const field = await screen.findByLabelText('E-mail')
      // `type="text"`: com `type="email"` o Chrome converte o domínio com
      // acento para punycode, e o legado não entraria (ver `EmailField`).
      expect(field).toHaveAttribute('type', 'text')
      expect(field).toHaveAttribute('inputmode', 'email')
      expect(field).toHaveAttribute('autocomplete', 'username')
      // A validação é a da tela (em português), não a do navegador.
      expect(field.closest('form')).toHaveAttribute('novalidate')
    },
  )

  it('o campo do esqueci tem os atributos de credencial', async () => {
    renderAt('/esqueci-senha')
    const field = await screen.findByLabelText('E-mail')
    expect(field).toHaveAttribute('inputmode', 'email')
    expect(field).toHaveAttribute('autocomplete', 'username')
    expect(field).toHaveAttribute('autocapitalize', 'none')
    expect(field).toHaveAttribute('spellcheck', 'false')
  })

  it.each([['/esqueci-senha'], ['/login']])(
    'o campo de e-mail (%s) para no limite da API (255)',
    async (path) => {
      renderAt(path)
      expect(await screen.findByLabelText('E-mail')).toHaveAttribute('maxlength', '255')
    },
  )

  it('login (página de entrar) só com espaços: erro local, sem chamar a API', async () => {
    const logins: unknown[] = []
    server.use(
      http.post('*/auth/login', async ({ request }) => {
        logins.push(await request.json())
        return HttpResponse.json({ message: 'x' }, { status: 401 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/login')
    await user.type(await screen.findByLabelText('E-mail'), '   ')
    await user.type(screen.getByLabelText('Senha'), 'senha-123')
    await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
    expect(await screen.findByText('Informe o e-mail.')).toBeInTheDocument()
    expect(logins).toEqual([])
  })

  it('o erro do campo some quando o usuário edita (esqueci e login)', async () => {
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), '   ')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByText('Informe o e-mail.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('E-mail'), 'a')
    expect(screen.queryByText('Informe o e-mail.')).toBeNull()
  })

  it('depois do 202, "Enviar de novo" volta ao formulário com o valor preservado', async () => {
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    await user.click(await screen.findByRole('button', { name: 'Enviar de novo' }))
    expect(screen.getByLabelText('E-mail')).toHaveValue('a@b.com')
  })

  it('login só com espaços: erro local, sem pedido', async () => {
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), '   ')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByText('Informe o e-mail.')).toBeInTheDocument()
    expect(requests).toEqual([])
  })

  it('o login leva à página de pedido', async () => {
    const user = userEvent.setup()
    renderAt('/login')
    await user.click(await screen.findByRole('link', { name: 'Esqueci minha senha' }))
    expect(await screen.findByRole('heading', { name: 'Esqueci minha senha' })).toBeInTheDocument()
  })

  it('envia o e-mail no campo `login` (PP-424, transição; a API apara e resolve a caixa) e mostra a mensagem neutra', async () => {
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), '  Op@X.com ')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByText(NEUTRAL)).toBeInTheDocument()
    // A tela tira as pontas; a caixa vai como veio.
    expect(requests).toEqual([{ login: 'Op@X.com' }])
  })

  it('o login manda o e-mail como `{ login, password }` (PP-424, transição; sem `email`), com a caixa como digitada', async () => {
    const logins: unknown[] = []
    server.use(
      http.post('*/auth/login', async ({ request }) => {
        logins.push(await request.json())
        return HttpResponse.json({ message: 'x' }, { status: 401 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/login')
    await user.type(await screen.findByLabelText('E-mail'), '  Op@X.com ')
    await user.type(screen.getByLabelText('Senha'), 'senha-123')
    await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
    const sent = { login: 'Op@X.com', password: 'senha-123' }
    await waitFor(() => expect(logins).toEqual([sent]))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(logins).toEqual([sent])
  })

  it.each([
    ['/login', /entrar no sistema/i],
    ['/esqueci-senha', /enviar link/i],
  ])(
    '%s: valor que não é e-mail (um login antigo) dá erro local, sem chamar a API',
    async (path, submit) => {
      const logins: unknown[] = []
      server.use(
        http.post('*/auth/login', async ({ request }) => {
          logins.push(await request.json())
          return HttpResponse.json({ message: 'x' }, { status: 401 })
        }),
      )
      const user = userEvent.setup()
      renderAt(path)
      await user.type(await screen.findByLabelText('E-mail'), 'maria.silva')
      if (path === '/login') await user.type(screen.getByLabelText('Senha'), 'senha-123')
      await user.click(screen.getByRole('button', { name: submit }))
      expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
      expect(logins).toEqual([])
      expect(requests).toEqual([])
    },
  )

  it('domínio com acento vai como digitado, sem punycode, no login e no "Esqueci"', async () => {
    const legacy = 'joao@construçõesabc.com.br'
    const logins: unknown[] = []
    server.use(
      http.post('*/auth/login', async ({ request }) => {
        logins.push(await request.json())
        return HttpResponse.json({ message: 'x' }, { status: 401 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/login')
    await user.type(await screen.findByLabelText('E-mail'), legacy)
    await user.type(screen.getByLabelText('Senha'), 'senha-123')
    await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
    await waitFor(() => expect(logins).toEqual([{ login: legacy, password: 'senha-123' }]))
    cleanup()

    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), legacy)
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByText(NEUTRAL)).toBeInTheDocument()
    expect(requests).toEqual([{ login: legacy }])
  })

  it.each(['ana@gav.c', 'joao@empresa.1a', 'ana@gav.com.'])(
    'e-mail legado que a migration gravou (%s) chega à API no login e no "Esqueci" (PP-250: o formato é da API)',
    async (legacy) => {
      const logins: unknown[] = []
      server.use(
        http.post('*/auth/login', async ({ request }) => {
          logins.push(await request.json())
          return HttpResponse.json({ message: 'x' }, { status: 401 })
        }),
      )
      const user = userEvent.setup()
      renderAt('/login')
      await user.type(await screen.findByLabelText('E-mail'), legacy)
      await user.type(screen.getByLabelText('Senha'), 'senha-123')
      await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
      await waitFor(() => expect(logins).toEqual([{ login: legacy, password: 'senha-123' }]))
      expect(screen.queryByText('Informe um e-mail válido.')).toBeNull()
      cleanup()

      renderAt('/esqueci-senha')
      await user.type(await screen.findByLabelText('E-mail'), legacy)
      await user.click(screen.getByRole('button', { name: 'Enviar link' }))
      expect(await screen.findByText(NEUTRAL)).toBeInTheDocument()
      expect(requests).toEqual([{ login: legacy }])
    },
  )

  it.each([
    [60, 'O link vale por 1 hora.'],
    [1, 'O link vale por 1 minuto.'],
    [90, 'O link vale por 90 minutos.'],
  ])('validade de %i minutos no 202: "%s"', async (minutes, text) => {
    server.use(
      http.post('*/auth/password-reset/request', () =>
        HttpResponse.json({ message: ACCEPTED, expiresInMinutes: minutes }, { status: 202 }),
      ),
    )
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByText(`${ACCEPTED} ${text}`)).toBeInTheDocument()
  })

  it('202 sem mensagem nem validade: textos neutros do front, sem número', async () => {
    server.use(
      http.post('*/auth/password-reset/request', () => new HttpResponse(null, { status: 202 })),
    )
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(
      await screen.findByText(
        'Se o e-mail estiver cadastrado, você receberá um link de redefinição. O link vale por tempo limitado.',
      ),
    ).toBeInTheDocument()
  })

  it.each([
    [400, { statusCode: 400, message: ['login must be shorter than or equal to 255 characters'] }],
    [403, { message: 'Forbidden' }],
    [404, { message: 'Not Found' }],
  ])(
    '%s não diz "link enviado": a API responde sempre 202, então nenhum e-mail saiu',
    async (status, body) => {
      server.use(
        http.post('*/auth/password-reset/request', () => HttpResponse.json(body, { status })),
      )
      const user = userEvent.setup()
      renderAt('/esqueci-senha')
      await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
      await user.click(screen.getByRole('button', { name: 'Enviar link' }))
      expect(
        await screen.findByText(
          'Não foi possível enviar o pedido. Confira o e-mail digitado e tente novamente.',
        ),
      ).toBeInTheDocument()
      expect(screen.queryByText(NEUTRAL)).not.toBeInTheDocument()
      expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
    },
  )

  it.each([
    [429, 'Muitos pedidos seguidos. Aguarde alguns minutos e tente novamente.'],
    [408, 'O pedido não foi processado. Tente novamente.'],
  ])(
    '%s não processou o pedido: mostra o motivo e mantém o formulário para tentar de novo',
    async (status, message) => {
      server.use(
        http.post('*/auth/password-reset/request', () =>
          HttpResponse.json({ message: 'x' }, { status }),
        ),
      )
      const user = userEvent.setup()
      renderAt('/esqueci-senha')
      await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
      await user.click(screen.getByRole('button', { name: 'Enviar link' }))
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.queryByText(NEUTRAL)).not.toBeInTheDocument()
      expect(screen.getByLabelText('E-mail')).toHaveValue('a@b.com')
      expect(screen.getByRole('button', { name: 'Enviar link' })).toBeEnabled()
    },
  )

  it('erro de rede mostra a mensagem de conexão e mantém o campo', async () => {
    server.use(http.post('*/auth/password-reset/request', () => HttpResponse.error()))
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(
      await screen.findByText('Sem resposta do servidor. Verifique sua conexão e tente novamente.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toHaveValue('a@b.com')
    expect(reportApiUnavailable).not.toHaveBeenCalled()
  })

  it('dois envios no mesmo tick geram um pedido só', async () => {
    let release!: () => void
    server.use(
      http.post('*/auth/password-reset/request', async ({ request }) => {
        requests.push(await request.json())
        await new Promise<void>((r) => (release = r))
        return HttpResponse.json({ message: ACCEPTED, expiresInMinutes: 30 }, { status: 202 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
    // Dois submits síncronos, antes de o React aplicar `disabled` — só o guard por ref segura.
    const form = screen.getByRole('button', { name: 'Enviar link' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(requests).toHaveLength(1))
    release()
    expect(await screen.findByText(NEUTRAL)).toBeInTheDocument()
    expect(requests).toHaveLength(1)
  })

  it('5xx da API diz que o servidor falhou (não a conexão nem a neutra) e só na tela', async () => {
    server.use(
      http.post('*/auth/password-reset/request', () =>
        HttpResponse.json({ message: 'x' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    renderAt('/esqueci-senha')
    await user.type(await screen.findByLabelText('E-mail'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(
      await screen.findByText(
        'O servidor não conseguiu processar o pedido agora. Tente novamente em instantes.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Sem resposta do servidor. Verifique sua conexão e tente novamente.'),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(NEUTRAL)).not.toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toHaveValue('a@b.com')
    expect(reportApiUnavailable).not.toHaveBeenCalled()
  })

  it('com sessão ativa, não abre: vai ao painel como o /login', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderAt('/esqueci-senha')
    // Sem nenhuma permissão, `getFirstAllowedRoute` cai em `/` — a Início
    // sempre sabe mostrar algo para o perfil (PP-98), nunca `/vouchers`
    // (exige `canReadQrCodeAndCode`, que este token não tem).
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/'))
    expect(screen.queryByRole('heading', { name: 'Esqueci minha senha' })).not.toBeInTheDocument()
  })
})
