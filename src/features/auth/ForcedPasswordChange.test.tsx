import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../../routes'
import { AuthProvider } from './context/AuthContext'
import { clearTokens, saveTokens } from './storage/token-store'
import { getTokens } from '../../test/stored-tokens'
import { notify } from '../../components/@core/CustomToast'

const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const server = setupServer(
  http.get('*/permissions', () => HttpResponse.json([])),
  http.post('*/auth/login', async ({ request }) => {
    const body = (await request.json()) as { login: string }
    if (body.login === 'vencida@example.com') {
      return HttpResponse.json(
        { code: 'TEMPORARY_PASSWORD_EXPIRED', message: 'x' },
        { status: 401 },
      )
    }
    return HttpResponse.json({
      mustChangePassword: true,
      reason: 'ADMIN_RESET',
      passwordChangeToken: 'restrito',
    })
  }),
  http.post('*/auth/change-password', () =>
    HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' }),
  ),
  http.get('*/auth/me', () =>
    HttpResponse.json({
      id: 'user-123',
      permissions: [],
      memberships: [{ company: { id: 'c', name: 'C' }, allUnits: true, units: [] }],
    }),
  ),
  // O catálogo de permissões (PP-98): `RequireMembership` espera ele
  // carregar antes de deixar a Início (destino após a troca) montar.
  http.get('*/permissions', () => HttpResponse.json([])),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  vi.clearAllMocks()
})
afterAll(() => server.close())

function renderApp(initial = '/login') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initial]}>
        <AuthProvider>
          <MainRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function entrar(login = 'marcada@example.com') {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('E-mail'), login)
  await user.type(screen.getByLabelText('Senha'), 'senha-atual')
  await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
  return user
}

function NavigateProbe() {
  const navigate = useNavigate()
  return (
    <div>
      {[
        '/dashboard',
        '/conta',
        '/login',
        '/qualquer-coisa',
        '/esqueci-senha',
        '/redefinir-senha#tok-x',
      ].map((path) => (
        <button key={path} type="button" onClick={() => navigate(path)}>{`ir ${path}`}</button>
      ))}
    </div>
  )
}

function renderAppWithProbe() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <NavigateProbe />
          <MainRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('/trocar-senha (PP-45)', () => {
  it('login de conta marcada abre a troca obrigatória e não grava tokens', async () => {
    renderApp()
    await entrar()
    expect(
      await screen.findByRole('heading', { name: 'Defina uma nova senha' }),
    ).toBeInTheDocument()
    expect(screen.getByText('O administrador pediu que você troque sua senha.')).toBeInTheDocument()
    expect(getTokens()).toBeNull()
  })

  it('dois envios no mesmo tick geram uma troca só', async () => {
    let calls = 0
    server.use(
      http.post('*/auth/change-password', async () => {
        calls += 1
        return new HttpResponse(null, { status: 503 })
      }),
    )
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    const form = screen.getByRole('button', { name: 'Salvar e entrar' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(calls).toBe(1)
  })

  it('valida localmente antes de chamar a API', async () => {
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-2')
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
    expect(screen.getByText('As senhas não conferem.')).toBeInTheDocument()
  })

  it('PASSWORD_UNCHANGED da API vira mensagem no campo', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ code: 'PASSWORD_UNCHANGED', message: 'x' }, { status: 422 }),
      ),
    )
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    // Diferente da senha do login (a checagem local não pega), mas a API
    // recusa — ex.: igual à senha anterior guardada no servidor.
    await user.type(screen.getByLabelText('Nova senha'), 'outra-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'outra-senha-1')
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
    expect(
      await screen.findByText('A nova senha precisa ser diferente da atual.'),
    ).toBeInTheDocument()
  })

  it('digitar de novo a senha do login dá erro local, sem requisição', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' }))
    server.use(http.post('*/auth/change-password', change))
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.type(screen.getByLabelText('Nova senha'), 'senha-atual')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'senha-atual')
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A nova senha precisa ser diferente da atual.',
    )
    expect(change).not.toHaveBeenCalled()
  })

  it.each([400, 422])(
    '%i de validação sem código: mensagem traduzida no campo, nunca o texto cru',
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
      renderApp()
      const user = await entrar()
      await screen.findByRole('heading', { name: 'Defina uma nova senha' })
      await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
      await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
      await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'A senha não foi aceita. Confira as regras e tente de novo.',
      )
      expect(screen.queryByText(/must be shorter/)).toBeNull()
      expect(notify.error).not.toHaveBeenCalled()
    },
  )

  it('troca bem-sucedida entra no painel', async () => {
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
    await waitFor(() => expect(getTokens()?.refreshToken).toBe('r-novo'))
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Defina uma nova senha' }),
      ).not.toBeInTheDocument(),
    )
    // Token sem nenhuma permissão: getFirstAllowedRoute manda para '/' (a
    // Início sempre sabe mostrar algo; `/vouchers` exige
    // `canReadQrCodeAndCode`, que este token não tem) — confirma que a rota
    // certa realmente montou, não só que a tela de troca sumiu.
    expect(await screen.findByRole('heading', { name: 'Início' })).toBeInTheDocument()
    // O aviso sai mesmo com a tela de troca já desmontada pela sessão aberta.
    expect(notify.success).toHaveBeenCalledWith('Senha alterada!')
  })

  it('troca aceita mas sessão que não sobe avisa que a senha JÁ foi alterada e volta ao login', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: 'nao-e-jwt', refreshToken: 'r-novo' }),
      ),
    )
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    // O aviso fica no login (persistente), não num toast que some.
    // PP-556: o aviso do login é `role="status"`, com título.
    expect(screen.getByRole('status')).toHaveTextContent('Senha alterada')
    expect(screen.getByRole('status')).toHaveTextContent('Senha alterada. Entre com a nova senha.')
    expect(notify.error).not.toHaveBeenCalled()
    expect(getTokens()).toBeNull()
  })

  it.each([
    ['sem code', () => new HttpResponse(null, { status: 401 })],
    [
      'com code desconhecido',
      () => HttpResponse.json({ code: 'ALGUM_CODIGO_NOVO', message: 'x' }, { status: 401 }),
    ],
  ])('401 %s do /auth/change-password expira a troca e volta ao login', async (_label, reply) => {
    server.use(http.post('*/auth/change-password', reply))
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Troca de senha',
        'Sua sessão para trocar a senha expirou. Entre novamente.',
      ),
    )
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
  })

  it.each([
    ['CURRENT_PASSWORD_INVALID', 422, 'A senha usada no login não confere mais. Entre de novo.'],
    [
      'TEMPORARY_PASSWORD_EXPIRED',
      401,
      'Sua senha temporária expirou. Peça uma nova ao administrador.',
    ],
  ])(
    '%s: mensagem própria (não "sessão de troca expirou") e volta ao login',
    async (code, status, message) => {
      server.use(
        http.post('*/auth/change-password', () =>
          HttpResponse.json({ code, message: 'x' }, { status }),
        ),
      )
      renderApp()
      const user = await entrar()
      await screen.findByRole('heading', { name: 'Defina uma nova senha' })
      await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
      await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
      await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }))
      await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Troca de senha', message))
      expect(notify.error).not.toHaveBeenCalledWith(
        'Troca de senha',
        'Sua sessão para trocar a senha expirou. Entre novamente.',
      )
      expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    },
  )

  it('"Sair" limpa o pendente e volta ao login', async () => {
    renderApp()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
  })

  it('motivo que o front não conhece: subtítulo genérico, não vazio', async () => {
    server.use(
      http.post('*/auth/login', () =>
        HttpResponse.json({
          mustChangePassword: true,
          reason: 'MOTIVO_NOVO',
          passwordChangeToken: 'restrito',
        }),
      ),
    )
    renderApp()
    await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    expect(screen.getByText('Defina sua nova senha para continuar.')).toBeInTheDocument()
  })

  it('contrato do back: refresh 401 da conta marcada encerra a sessão e o login seguinte abre a troca obrigatória', async () => {
    const expired = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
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
    server.use(
      // `POST /auth/refresh` de conta com `mustChangePassword`: 401, sem par.
      http.post('*/auth/refresh', () =>
        HttpResponse.json(
          { statusCode: 401, message: 'Password change required' },
          { status: 401 },
        ),
      ),
    )
    saveTokens({ accessToken: expired, refreshToken: 'r1' })
    renderApp('/dashboard')
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    expect(getTokens()).toBeNull()
    await entrar()
    expect(
      await screen.findByRole('heading', { name: 'Defina uma nova senha' }),
    ).toBeInTheDocument()
    expect(getTokens()).toBeNull()
  })

  it('/trocar-senha sem pendente (ex.: recarregou a página) vai para o login', async () => {
    renderApp('/trocar-senha')
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
  })

  it('temporária vencida mostra a mensagem própria no login', async () => {
    renderApp()
    await entrar('vencida@example.com')
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Falha ao entrar',
        'Sua senha temporária expirou. Peça uma nova ao administrador.',
      ),
    )
  })

  it('com troca pendente, o link de redefinição oferece sair e então abre (não some no gate)', async () => {
    renderAppWithProbe()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    await user.click(screen.getByRole('button', { name: 'ir /redefinir-senha#tok-x' }))
    // A troca pendente conta como sessão aberta: o link não some — a tela
    // oferece sair, e sair descarta a pendente e abre a redefinição.
    expect(
      await screen.findByText(/Há uma troca de senha obrigatória em andamento nesta aba/),
    ).toBeInTheDocument()
    // Outra aba entrou com a sessão dela: sair da pendente não apaga o par dela.
    saveTokens({ accessToken: 'outra-aba', refreshToken: 'r-outra-aba' })
    await user.click(screen.getByRole('button', { name: 'Sair e redefinir a senha' }))
    expect(await screen.findByRole('heading', { name: 'Crie uma nova senha' })).toBeInTheDocument()
    expect(getTokens()).toEqual({ accessToken: 'outra-aba', refreshToken: 'r-outra-aba' })
  })

  it('com troca pendente, qualquer rota volta para /trocar-senha', async () => {
    renderAppWithProbe()
    const user = await entrar()
    await screen.findByRole('heading', { name: 'Defina uma nova senha' })
    for (const path of ['/dashboard', '/conta', '/login', '/qualquer-coisa', '/esqueci-senha']) {
      await user.click(screen.getByRole('button', { name: `ir ${path}` }))
      expect(
        await screen.findByRole('heading', { name: 'Defina uma nova senha' }),
      ).toBeInTheDocument()
    }
    expect(getTokens()).toBeNull()
  })
})
