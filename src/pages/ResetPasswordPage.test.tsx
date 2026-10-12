import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../routes'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { clearTokens, saveTokens } from '../features/auth/storage/token-store'
import { getTokens } from '../test/stored-tokens'
import { notify } from '../components/@core/CustomToast'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Mesmo token válido usado em AccountPage.test.tsx (exp em 9999999999).
const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

// Vencido (exp no passado), com `sub`: sessão guardada que precisa de refresh.
const EXPIRED = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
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

let confirmBody: unknown = null
const server = setupServer(
  http.post('*/auth/password-reset/confirm', async ({ request }) => {
    confirmBody = await request.json()
    return new HttpResponse(null, { status: 204 })
  }),
  http.get('*/auth/me', () => HttpResponse.json({ id: 'user-123', permissions: [] })),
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

function GoToOtherLink() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate('/redefinir-senha#tok-novo')}>
      ir para outro link
    </button>
  )
}

function LocationProbe() {
  const { pathname, hash } = useLocation()
  return <output data-testid="location">{`${pathname}${hash}`}</output>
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
          <GoToOtherLink />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function preencherDepoisDeSair() {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Sair e redefinir a senha' }))
  await user.type(await screen.findByLabelText('Nova senha'), 'nova-senha-1')
  await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
  await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
}

async function preencher(nova: string, confirma: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Nova senha'), nova)
  await user.type(screen.getByLabelText('Confirmar nova senha'), confirma)
  await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
  return user
}

describe('/redefinir-senha#<token> (PP-45 parte 2)', () => {
  it('sucesso: manda o token do fragmento, avisa e volta ao login', async () => {
    renderAt('/redefinir-senha#tok-A_b-9')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() =>
      expect(confirmBody).toEqual({
        token: 'tok-A_b-9',
        newPassword: 'nova-senha-1',
        confirmPassword: 'nova-senha-1',
      }),
    )
    expect(notify.success).toHaveBeenCalledWith('Senha redefinida', 'Entre com a nova senha.')
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
  })

  it('valida localmente: curta e diferentes', async () => {
    renderAt('/redefinir-senha#t')
    await preencher('abc', 'abc')
    expect(screen.getByText('A senha precisa ter pelo menos 8 caracteres.')).toBeInTheDocument()
    expect(confirmBody).toBeNull()
  })

  it('confirmação diferente', async () => {
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-2')
    expect(screen.getByText('As senhas não conferem.')).toBeInTheDocument()
  })

  it('token inválido: mensagem e link para pedir outro', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json({ code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'x' }, { status: 400 }),
      ),
    )
    renderAt('/redefinir-senha#velho')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Este link expirou ou já foi usado.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pedir um novo link' })).toHaveAttribute(
      'href',
      '/esqueci-senha',
    )
  })

  it('PASSWORD_CONFIRMATION_MISMATCH da API vira mensagem no campo', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json(
          { code: 'PASSWORD_CONFIRMATION_MISMATCH', message: 'x' },
          { status: 400 },
        ),
      ),
    )
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('As senhas não conferem.')).toBeInTheDocument()
  })

  it('não grava nada em storage', async () => {
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(confirmBody).not.toBeNull())
    const persisted = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
    expect(persisted).not.toContain('nova-senha-1')
  })

  it('com sessão ativa, o link não some: diz quem está conectado, mantém a sessão e oferece sair', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderAt('/redefinir-senha#tok-A')
    expect(await screen.findByText(/Você está conectado como/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument()
    expect(confirmBody).toBeNull()
    expect(getTokens()).toEqual({ accessToken: ACCESS, refreshToken: 'r1' })
    expect(screen.getByRole('link', { name: 'Voltar ao painel' })).toBeInTheDocument()

    // Sair abre a redefinição com o token do link, sem pedir outro e-mail.
    await preencherDepoisDeSair()
    await waitFor(() =>
      expect(confirmBody).toEqual({
        token: 'tok-A',
        newPassword: 'nova-senha-1',
        confirmPassword: 'nova-senha-1',
      }),
    )
    expect(getTokens()).toBeNull()
  })

  it('sessão guardada que não pôde ser confirmada NÃO bloqueia o link; o sucesso tira só o aviso, o par fica', async () => {
    server.use(http.post('*/auth/refresh', () => new HttpResponse(null, { status: 503 })))
    saveTokens({ accessToken: EXPIRED, refreshToken: 'r1' })
    renderAt('/redefinir-senha#tok-A')
    // A restauração tenta o refresh UMA vez e desiste ("não confirmada").
    await screen.findByLabelText('Nova senha')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(confirmBody).toMatchObject({ token: 'tok-A' }))
    // O par pode ser de outra conta ou aba: fica. Sai só o aviso.
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    expect(getTokens()).toEqual({ accessToken: EXPIRED, refreshToken: 'r1' })
    expect(screen.queryByText(/Não foi possível confirmar sua sessão/)).toBeNull()
  })

  it('aviso de sessão expirada anterior: o sucesso da redefinição também o tira', async () => {
    server.use(
      http.post('*/auth/refresh', () =>
        HttpResponse.json(
          { statusCode: 401, message: 'Token has been revoked', code: 'SESSION_REVOKED' },
          { status: 401 },
        ),
      ),
    )
    saveTokens({ accessToken: EXPIRED, refreshToken: 'r1' })
    renderAt('/login')
    expect(await screen.findByText('Sua sessão expirou. Entre novamente.')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('link', { name: /esqueci/i }))
    await screen.findByLabelText('E-mail ou login')
    // O link do e-mail aberto nesta aba.
    await user.click(screen.getByRole('button', { name: 'ir para outro link' }))
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(confirmBody).toMatchObject({ token: 'tok-novo' }))
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    expect(screen.queryByText('Sua sessão expirou. Entre novamente.')).toBeNull()
  })

  it('"conectado como" usa o primeiro identificador não vazio', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({ id: 'user-123', login: '', email: 'ana@x.com', permissions: [] }),
      ),
    )
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderAt('/redefinir-senha#tok-A')
    expect(await screen.findByText(/Você está conectado como ana@x\.com\./)).toBeInTheDocument()
  })

  it('resposta de um link antigo que chega depois de abrir outro link não navega nem avisa', async () => {
    let release: () => void = () => {}
    server.use(
      http.post('*/auth/password-reset/confirm', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderAt('/redefinir-senha#tok-velho')
    await preencher('nova-senha-1', 'nova-senha-1')
    await user.click(screen.getByRole('button', { name: 'ir para outro link' }))
    expect(await screen.findByLabelText('Nova senha')).toHaveValue('')
    release()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/redefinir-senha#tok-novo$/)
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('link antigo com o token no caminho: o endereço passa para o fragmento e a redefinição segue', async () => {
    renderAt('/redefinir-senha/tok-velho')
    await screen.findByLabelText('Nova senha')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/redefinir-senha#tok-velho$/)
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(confirmBody).toMatchObject({ token: 'tok-velho' }))
  })

  it('outro link aberto na mesma aba (só o fragmento muda): o formulário recomeça', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json({ code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'x' }, { status: 400 }),
      ),
    )
    const user = userEvent.setup()
    renderAt('/redefinir-senha#tok-velho-usado')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Este link expirou ou já foi usado.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ir para outro link' }))
    expect(await screen.findByLabelText('Nova senha')).toHaveValue('')
  })

  it('token com % no fragmento não derruba a tela (não é decodificado)', async () => {
    renderAt('/redefinir-senha#abc%E0%A4%A')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(confirmBody).toMatchObject({ token: 'abc%E0%A4%A' }))
  })

  it('/redefinir-senha sem token: link incompleto, sem formulário', async () => {
    renderAt('/redefinir-senha')
    expect(await screen.findByText(/Este link está incompleto/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument()
  })

  it('com sessão aberta e link sem token: vai ao painel, sem oferecer "Sair"', async () => {
    saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
    renderAt('/redefinir-senha')
    // Sem nenhuma permissão, `getFirstAllowedRoute` cai em `/` — a Início
    // sempre sabe mostrar algo; `/vouchers` exige `canReadQrCodeAndCode`.
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/'))
    expect(screen.queryByRole('button', { name: 'Sair e redefinir a senha' })).toBeNull()
    expect(getTokens()).toEqual({ accessToken: ACCESS, refreshToken: 'r1' })
  })

  it('400 sem código e sem corpo de validação (proxy, corpo vazio): falha genérica, não erro de campo', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () => new HttpResponse(null, { status: 400 })),
    )
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Redefinir senha',
        'Não foi possível salvar a senha. Tente novamente em instantes.',
      ),
    )
    expect(screen.queryByText(/A senha não foi aceita/)).toBeNull()
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument()
  })

  it('400 sem código sobre a senha (ex.: MaxLength): mensagem traduzida no campo, não o texto cru nem link inválido', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json(
          {
            statusCode: 400,
            message: ['newPassword must be shorter than or equal to 128 characters'],
          },
          { status: 400 },
        ),
      ),
    )
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(
      await screen.findByText('A senha não foi aceita. Confira as regras e tente de novo.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/must be shorter/)).toBeNull()
    expect(screen.queryByText('Este link expirou ou já foi usado.')).not.toBeInTheDocument()
  })

  it('senha acima do limite da API é recusada antes de enviar', async () => {
    renderAt('/redefinir-senha#t')
    const longa = 'a'.repeat(129)
    const user = userEvent.setup()
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: longa } })
    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: longa } })
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(
      await screen.findByText('A senha pode ter no máximo 128 caracteres.'),
    ).toBeInTheDocument()
    expect(confirmBody).toBeNull()
  })

  it.each([
    ['rede', () => HttpResponse.error()],
    ['502', () => new HttpResponse(null, { status: 502 })],
    ['504', () => new HttpResponse(null, { status: 504 })],
  ])(
    'sem resposta (%s): avisa que a senha pode ter mudado e os campos seguem editáveis',
    async (_label, reply) => {
      server.use(http.post('*/auth/password-reset/confirm', reply))
      renderAt('/redefinir-senha#t')
      await preencher('nova-senha-1', 'nova-senha-1')
      expect(
        await screen.findByText(
          'Não tivemos resposta do servidor. Se a senha tiver sido alterada, entre com ela; senão, tente de novo.',
        ),
      ).toBeInTheDocument()
      expect(screen.getByLabelText('Nova senha')).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Salvar nova senha' })).toBeEnabled()
    },
  )

  it('429 é recusa, não "sem resposta": TOKEN_INVALID depois dele é "link expirou"', async () => {
    let calls = 0
    server.use(
      http.post('*/auth/password-reset/confirm', () => {
        calls += 1
        return calls === 1
          ? new HttpResponse(null, { status: 429 })
          : HttpResponse.json(
              { code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'x' },
              { status: 400 },
            )
      }),
    )
    renderAt('/redefinir-senha#t')
    const user = await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(calls).toBe(1))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Redefinir senha',
        'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
      ),
    )
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(await screen.findByText('Este link expirou ou já foi usado.')).toBeInTheDocument()
  })

  it('TOKEN_INVALID depois de uma falha sem resposta: "talvez pela tentativa anterior"', async () => {
    let calls = 0
    server.use(
      http.post('*/auth/password-reset/confirm', () => {
        calls += 1
        return calls === 1
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json(
              { code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'x' },
              { status: 400 },
            )
      }),
    )
    renderAt('/redefinir-senha#t')
    const user = await preencher('nova-senha-1', 'nova-senha-1')
    await screen.findByText(
      'Não tivemos resposta do servidor. Se a senha tiver sido alterada, entre com ela; senão, tente de novo.',
    )
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(
      await screen.findByText(
        'Este link já foi usado — talvez pela tentativa anterior. Tente entrar com a nova senha ou peça um novo link. Se você tentou outra senha depois, a que vale pode ser a PRIMEIRA que você enviou.',
      ),
    ).toBeInTheDocument()
  })

  it('campos desabilitados enquanto o pedido está em voo', async () => {
    server.use(http.post('*/auth/password-reset/confirm', () => new Promise<never>(() => {})))
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(screen.getByLabelText('Nova senha')).toBeDisabled())
    expect(screen.getByLabelText('Confirmar nova senha')).toBeDisabled()
  })

  it('dois envios no mesmo tick geram uma confirmação só', async () => {
    let release!: () => void
    let calls = 0
    server.use(
      http.post('*/auth/password-reset/confirm', async () => {
        calls += 1
        await new Promise<void>((r) => (release = r))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderAt('/redefinir-senha#t')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    // Dois submits síncronos, antes de o React aplicar `disabled` — só o guard por ref segura.
    const form = screen.getByRole('button', { name: 'Salvar nova senha' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(calls).toBe(1))
    release()
    await screen.findByRole('button', { name: /entrar no sistema/i })
    expect(calls).toBe(1)
  })

  it('token mal formado: a API responde PASSWORD_RESET_TOKEN_INVALID e a tela mostra o link inválido', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json({ code: 'PASSWORD_RESET_TOKEN_INVALID', message: 'x' }, { status: 400 }),
      ),
    )
    renderAt('/redefinir-senha#cortado')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Este link expirou ou já foi usado.')).toBeInTheDocument()
  })

  it('400 sem código fala do token, mas a tela não adivinha pela mensagem: mensagem traduzida no campo', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json(
          { statusCode: 400, message: ['token must be shorter than or equal to 256 characters'] },
          { status: 400 },
        ),
      ),
    )
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    expect(
      await screen.findByText('A senha não foi aceita. Confira as regras e tente de novo.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Este link expirou ou já foi usado.')).not.toBeInTheDocument()
  })

  it('tamanho em code points, como o class-validator: 128 emojis passam, 129 não', async () => {
    renderAt('/redefinir-senha#t')
    const user = userEvent.setup()
    const ok = '😀'.repeat(128)
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: ok + '😀' } })
    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), {
      target: { value: ok + '😀' },
    })
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(
      await screen.findByText('A senha pode ter no máximo 128 caracteres.'),
    ).toBeInTheDocument()
    expect(confirmBody).toBeNull()

    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: ok } })
    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: ok } })
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    await waitFor(() => expect(confirmBody).toMatchObject({ newPassword: ok }))
  })

  it('400 com código desconhecido cai na mensagem genérica (não senha curta)', async () => {
    server.use(
      http.post('*/auth/password-reset/confirm', () =>
        HttpResponse.json({ code: 'ALGUM_CODIGO_DESCONHECIDO', message: 'x' }, { status: 400 }),
      ),
    )
    renderAt('/redefinir-senha#t')
    await preencher('nova-senha-1', 'nova-senha-1')
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Redefinir senha',
        'Não foi possível salvar a senha. Tente novamente em instantes.',
      ),
    )
    expect(
      screen.queryByText('A senha precisa ter pelo menos 8 caracteres.'),
    ).not.toBeInTheDocument()
  })
})
