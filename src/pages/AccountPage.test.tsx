import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../routes'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { clearTokens, saveTokens } from '../features/auth/storage/token-store'
import { getTokens } from '../test/stored-tokens'
import { notify } from '../components/@core/CustomToast'
import { apiRequest } from '../lib/api/api-client'

// `VITE_PARTNER_WEB` (PP-526): lida a cada render; cada teste liga a área do parceiro.
const envState = vi.hoisted(() => ({ partnerWeb: false }))
vi.mock('../../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../config/env')>()
  return {
    env: {
      ...actual.env,
      get partnerWeb() {
        return envState.partnerWeb
      },
    },
  }
})

const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

// Mesmo token expirado usado em AuthIntegration.test.tsx (iat/exp no passado).
// Vencido, com todas as claims (dono legível).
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
vi.mock('../components/@core/CustomToast', () => ({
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
  envState.partnerWeb = false
  server.resetHandlers()
  clearTokens()
  vi.clearAllMocks()
})
afterAll(() => server.close())

function renderConta(path = '/conta') {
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

async function preencher(atual: string, nova: string, confirma: string) {
  const user = userEvent.setup()
  await screen.findByRole('heading', { name: 'Minha conta' })
  await user.type(screen.getByLabelText('Senha atual'), atual)
  await user.type(screen.getByLabelText('Nova senha'), nova)
  await user.type(screen.getByLabelText('Confirmar nova senha'), confirma)
  await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
}

describe('/conta (PP-45)', () => {
  it('sem vínculo fora da /conta: a tela explicativa sem "Voltar" (cairia nela mesma)', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] }),
      ),
    )
    renderConta('/vouchers')
    expect(await screen.findByRole('heading', { name: 'Conta sem vínculo' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Voltar' })).toBeNull()
  })

  it('/conta/ (barra no fim) sem vínculo abre como /conta', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] }),
      ),
    )
    renderConta('/conta/')
    expect(await screen.findByRole('heading', { name: 'Minha conta' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Voltar' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Minha conta' })).toBeInTheDocument()
  })

  it('/auth/me "sem vínculo" segura a entrada: a /conta já abre na moldura enxuta, com "Voltar"', async () => {
    let releaseMe: () => void = () => {}
    server.use(
      http.get('*/auth/me', async () => {
        await new Promise<void>((resolve) => {
          releaseMe = resolve
        })
        return HttpResponse.json({ id: 'user-123', permissions: [], memberships: [] })
      }),
    )
    renderConta()
    await new Promise((resolve) => setTimeout(resolve, 50))
    // Nada na tela antes do perfil: nem a página com menu, nem listas.
    expect(screen.queryByRole('heading', { name: 'Minha conta' })).toBeNull()
    releaseMe()
    expect(await screen.findByRole('heading', { name: 'Minha conta' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar' })).toBeInTheDocument()
  })

  it('dois envios no mesmo tick geram uma troca só', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change))
    renderConta()
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Minha conta' })
    await user.type(screen.getByLabelText('Senha atual'), 'atual-1234')
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    const form = screen.getByRole('button', { name: 'Alterar senha' }).closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Senha alterada'))
    expect(change).toHaveBeenCalledTimes(1)
  })

  it('offline, a troca não fica pausada: sai e a falha aparece', async () => {
    server.use(http.post('*/auth/change-password', () => HttpResponse.error()))
    renderConta()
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
      renderConta()
      await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'A senha não foi aceita. Confira as regras e tente de novo.',
      )
      expect(screen.queryByText(/must be shorter/)).toBeNull()
      expect(notify.error).not.toHaveBeenCalled()
    },
  )

  it('sucesso grava o par novo e avisa', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r-novo' }),
      ),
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

  it('401 sem código com refresh recusado desloga com o aviso só no login, sem toast nem erro no campo', async () => {
    const refresh = vi.fn(() => new HttpResponse(null, { status: 401 }))
    server.use(
      http.post('*/auth/change-password', () => new HttpResponse(null, { status: 401 })),
      http.post('*/auth/refresh', refresh),
    )
    renderConta()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(getTokens()).toBeNull())
    expect(screen.queryByText('Senha atual incorreta.')).not.toBeInTheDocument()
    // O 401 sem código passou pelo ciclo de refresh do api-client.
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('button', { name: /entrar no sistema/i })).toBeInTheDocument()
    // "Sessão expirou" aparece uma vez só: no login, não num toast a mais.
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
    renderConta()
    await screen.findByRole('heading', { name: 'Minha conta' })
    // Simula os 15 min de ociosidade em /conta: o access token guardado vence
    // enquanto o refresh token (dias de validade) continua bom.
    saveTokens({ accessToken: MOCK_EXPIRED_ACCESS_TOKEN, refreshToken: 'r1' })

    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')

    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Senha alterada'))
    expect(screen.getByRole('heading', { name: 'Minha conta' })).toBeInTheDocument()
    expect(getTokens()?.refreshToken).toBe('r-pos-troca')
  })

  it('access token vencido cujo refresh também falha desloga com aviso de sessão expirada', async () => {
    server.use(
      http.post('*/auth/refresh', () => new HttpResponse(null, { status: 401 })),
      // O guard de JWT recusa o access token vencido: 401 sem `code`.
      http.post('*/auth/change-password', () => new HttpResponse(null, { status: 401 })),
    )
    renderConta()
    await screen.findByRole('heading', { name: 'Minha conta' })
    saveTokens({ accessToken: MOCK_EXPIRED_ACCESS_TOKEN, refreshToken: 'r1' })

    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')

    await waitFor(() => expect(getTokens()).toBeNull())
    expect(await screen.findByText('Sua sessão expirou. Entre novamente.')).toBeInTheDocument()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('senha atual vazia: erro local, sem requisição', async () => {
    const change = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change))
    renderConta()
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Minha conta' })
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-1')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-1')
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
    expect(await screen.findByText('Informe a senha atual.')).toBeInTheDocument()
    expect(change).not.toHaveBeenCalled()
  })

  it('401 com code desconhecido é a sessão: renova, tenta uma vez mais e, recusado de novo, desloga com o aviso', async () => {
    const change = vi.fn(() =>
      HttpResponse.json({ code: 'ALGUM_CODIGO_NOVO', message: 'x' }, { status: 401 }),
    )
    const refresh = vi.fn(() => HttpResponse.json({ accessToken: ACCESS, refreshToken: 'r2' }))
    server.use(http.post('*/auth/change-password', change), http.post('*/auth/refresh', refresh))
    renderConta()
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
    renderConta()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Senha alterada. Entre com a nova senha.')).toBeInTheDocument()
    expect(getTokens()).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })
})

describe('/conta — e-mail (PP-250)', () => {
  const meWith = (extra: Record<string, unknown>) =>
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({
          id: 'user-123',
          permissions: [],
          memberships: [{ company: { id: 'c', name: 'C' }, allUnits: true, units: [] }],
          email: 'eu@gav.com.br',
          emailVerified: true,
          emailVerificationEnabled: true,
          ...extra,
        }),
      ),
    )

  it('só leitura: diz que é o e-mail de entrar e que a troca é com um administrador', async () => {
    meWith({ pendingEmail: null })
    renderConta()
    expect(await screen.findByText('eu@gav.com.br')).toBeInTheDocument()
    expect(
      screen.getByText(
        'É o e-mail que você usa para entrar. Para trocá-lo, peça a um administrador.',
      ),
    ).toBeInTheDocument()
    // Nenhum campo de e-mail editável na própria conta.
    expect(screen.queryByRole('textbox', { name: /e-mail/i })).toBeNull()
    expect(screen.queryByTestId('pending-email-notice')).toBeNull()
  })

  it('com troca pendente pedida por um administrador: mostra o endereço novo e que o atual segue valendo', async () => {
    meWith({ pendingEmail: 'novo@gav.com.br' })
    renderConta()
    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: novo@gav.com.br')
    expect(notice).toHaveTextContent(
      'Até você abrir esse link, o e-mail atual continua valendo para entrar.',
    )
    expect(screen.getByText('eu@gav.com.br')).toBeInTheDocument()
  })

  it('com troca pendente: reenvia o link para o endereço novo dali mesmo (o atual já validado)', async () => {
    meWith({ pendingEmail: 'novo@gav.com.br' })
    let resendCalls = 0
    server.use(
      http.post('*/auth/email-verification', () => {
        resendCalls++
        return HttpResponse.json({ message: 'ok', expiresInHours: 24 }, { status: 202 })
      }),
    )
    renderConta()
    const notice = await screen.findByTestId('pending-email-notice')
    const button = within(notice).getByRole('button', { name: 'Enviar link de validação' })

    fireEvent.click(button)

    expect(
      await within(notice).findByText(
        'Link enviado para novo@gav.com.br. O link vale por 24 horas.',
      ),
    ).toBeInTheDocument()
    expect(resendCalls).toBe(1)
    expect(within(notice).getByRole('button', { name: 'Enviar link de validação' })).toBeDisabled()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('PP-248: validação DESLIGADA no ambiente — sem selo, sem aviso do topo e sem botão de reenvio', async () => {
    meWith({
      emailVerified: false,
      emailVerificationEnabled: false,
      pendingEmail: 'novo@gav.com.br',
    })
    renderConta()
    expect(await screen.findByTestId('pending-email-notice')).toBeInTheDocument()
    expect(screen.queryByText('Não validado')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enviar link de validação' })).toBeNull()
    expect(screen.queryByRole('region', { name: /Aviso de/ })).toBeNull()
  })

  it('PP-248: uma API sem o campo (anterior) conta como desligada', async () => {
    meWith({ emailVerified: false, emailVerificationEnabled: undefined })
    renderConta()
    expect(await screen.findByText('eu@gav.com.br')).toBeInTheDocument()
    expect(screen.queryByText('Não validado')).toBeNull()
    expect(screen.queryByRole('region', { name: /Aviso de/ })).toBeNull()
  })

  it('sem e-mail atual, com um endereço pendente: o aviso fala de cadastro (não de troca) e reenvia dali', async () => {
    meWith({ email: null, emailVerified: false, pendingEmail: 'primeiro@gav.com.br' })
    let resendCalls = 0
    server.use(
      http.post('*/auth/email-verification', () => {
        resendCalls++
        return HttpResponse.json({ message: 'ok', expiresInHours: 24 }, { status: 202 })
      }),
    )
    renderConta()
    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: primeiro@gav.com.br')
    expect(notice).toHaveTextContent('Abra o link para concluir o cadastro do seu acesso.')
    expect(notice).not.toHaveTextContent('e-mail atual')
    expect(screen.queryByText(/Nenhum e-mail cadastrado/)).toBeNull()
    // O aviso do topo também não fala de "e-mail atual".
    const banner = screen.getByRole('region', { name: 'Aviso de troca de e-mail pendente' })
    expect(banner).toHaveTextContent(
      'Confirme o e-mail primeiro@gav.com.br para concluir o cadastro do seu acesso.',
    )
    expect(banner).not.toHaveTextContent('e-mail atual')

    fireEvent.click(within(notice).getByRole('button', { name: 'Enviar link de validação' }))
    expect(
      await within(notice).findByText(
        'Link enviado para primeiro@gav.com.br. O link vale por 24 horas.',
      ),
    ).toBeInTheDocument()
    expect(resendCalls).toBe(1)
  })
})

describe('/conta — área do parceiro (PP-748)', () => {
  const partnerToken = (jti: string) =>
    `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(
      JSON.stringify({
        sub: 'user-parceiro',
        tenant: 'gav',
        establishmentId: 'est-1',
        permissions: [],
        tokenVersion: 0,
        jti,
        iat: 1785443691,
        exp: 9999999999,
      }),
    ).replace(/=+$/, '')}.signature`
  const ACCESS_1 = partnerToken('a1')
  const ACCESS_2 = partnerToken('a2')
  const ACCESS_3 = partnerToken('a3')

  const PARTNER_ME = {
    id: 'user-parceiro',
    permissions: [],
    establishmentId: 'est-1',
    establishment: { id: 'est-1', name: 'Restaurante Exemplo' },
    memberships: [],
  }

  function renderPartnerConta() {
    envState.partnerWeb = true
    server.use(http.get('*/auth/me', () => HttpResponse.json(PARTNER_ME)))
    saveTokens({ accessToken: ACCESS_1, refreshToken: 'r1' })
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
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

  it('trilha "Início › Minha conta" com Início em /parceiro, e o item no menu do parceiro', async () => {
    renderPartnerConta()
    const trail = await screen.findByRole('navigation', { name: 'Trilha' })
    expect(within(trail).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/parceiro')
    expect(within(trail).getByText('Minha conta')).toHaveAttribute('aria-current', 'page')
    const nav = screen.getAllByRole('link', { name: 'Minha conta' })
    expect(nav.some((link) => link.getAttribute('href') === '/conta')).toBe(true)
  })

  it('o AccountMenu leva a /conta', async () => {
    renderPartnerConta()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Menu da conta' }))
    expect(screen.getByRole('menuitem', { name: 'Minha conta' })).toBeInTheDocument()
  })

  it('conta central: a trilha volta a / (não a /parceiro)', async () => {
    renderConta()
    const trail = await screen.findByRole('navigation', { name: 'Trilha' })
    expect(within(trail).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
  })

  it('troca com sessão de parceiro: a chamada seguinte já leva o token novo e o refresh segue íntegro', async () => {
    const refresh = vi.fn(() => HttpResponse.json({ accessToken: ACCESS_3, refreshToken: 'r3' }))
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: ACCESS_2, refreshToken: 'r2' }),
      ),
      http.post('*/auth/refresh', refresh),
      // O access token da troca "vence" no servidor: só o terceiro passa.
      http.get('*/establishments/est-1/ping', ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${ACCESS_3}`
          ? HttpResponse.json({ ok: true })
          : new HttpResponse(null, { status: 401 }),
      ),
      http.get('*/establishments/est-1/pong', ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${ACCESS_3}`
          ? HttpResponse.json({ ok: true })
          : new HttpResponse(null, { status: 401 }),
      ),
    )
    renderPartnerConta()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    await waitFor(() => expect(getTokens()?.accessToken).toBe(ACCESS_2))
    expect(getTokens()?.refreshToken).toBe('r2')

    // A próxima chamada da área do parceiro usa o par guardado pela troca…
    const seen: Array<string | null> = []
    server.use(
      http.get('*/establishments/est-1/seen', ({ request }) => {
        seen.push(request.headers.get('Authorization'))
        return HttpResponse.json({ ok: true })
      }),
    )
    await apiRequest('/establishments/est-1/seen')
    expect(seen).toEqual([`Bearer ${ACCESS_2}`])

    // …e, se ela cai em 401, duas chamadas simultâneas esperam UM refresh
    // (`isRefreshing`/`failedQueue`) e as duas terminam com o token renovado.
    const results = await Promise.all([
      apiRequest('/establishments/est-1/ping'),
      apiRequest('/establishments/est-1/pong'),
    ])
    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(getTokens()?.refreshToken).toBe('r3')
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('senha atual errada aparece no formulário, sem toast', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ code: 'CURRENT_PASSWORD_INVALID', message: 'x' }, { status: 401 }),
      ),
    )
    renderPartnerConta()
    await preencher('errada-123', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Senha atual incorreta.')).toBeInTheDocument()
    expect(notify.error).not.toHaveBeenCalled()
    expect(getTokens()?.refreshToken).toBe('r1')
  })

  it('senhas que não conferem aparecem no formulário, sem requisição', async () => {
    const change = vi.fn()
    server.use(http.post('*/auth/change-password', change))
    renderPartnerConta()
    await preencher('atual-1234', 'nova-senha-1', 'outra-senha-2')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(change).not.toHaveBeenCalled()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('troca concluída sem par utilizável encerra a sessão e deixa o aviso no login', async () => {
    server.use(
      http.post('*/auth/change-password', () =>
        HttpResponse.json({ accessToken: 'nao-e-jwt', refreshToken: 'r2' }),
      ),
    )
    renderPartnerConta()
    await preencher('atual-1234', 'nova-senha-1', 'nova-senha-1')
    expect(await screen.findByText('Senha alterada. Entre com a nova senha.')).toBeInTheDocument()
    expect(getTokens()).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })
})
