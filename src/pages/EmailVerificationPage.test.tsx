import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../routes'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { useAuth } from '../features/auth/context/use-auth'
import { clearTokens, readEndReason, saveTokens } from '../features/auth/storage/token-store'
import { getTokens } from '../test/stored-tokens'
import { PASSWORD_MESSAGES } from '../features/auth/password-rules'
import { EMAIL_NOT_VERIFIED_TEXT } from '../features/auth/components/EmailVerificationBanner'
import { notify } from '../components/@core/CustomToast'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Mesmo token válido de AccountPage.test.tsx (sub user-123, exp 9999999999).
const ACCESS =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

/** O que o `/auth/me` responde agora — o teste troca no meio. */
let emailVerified = false
/** PP-250: a troca de e-mail pendente que o `/auth/me` informa (`null`: nenhuma). */
let pendingEmail: string | null = null
let meCalls = 0
let confirmCalls: Array<{ body: unknown; authorization: string | null }> = []

const me = () =>
  HttpResponse.json({
    id: 'user-123',
    permissions: [],
    email: 'ana@gav.com.br',
    emailVerified,
    emailVerifiedAt: emailVerified ? '2026-10-12T00:00:00.000Z' : null,
    emailVerificationEnabled: true,
    pendingEmail,
    memberships: [{ company: { id: 'c', name: 'C' }, allUnits: true, units: [] }],
  })

const server = setupServer(
  http.get('*/auth/me', () => {
    meCalls++
    return me()
  }),
  http.post('*/auth/email-verification/confirm', async ({ request }) => {
    confirmCalls.push({
      body: await request.json(),
      authorization: request.headers.get('authorization'),
    })
    emailVerified = true
    return new HttpResponse(null, { status: 204 })
  }),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
  emailVerified = false
  pendingEmail = null
  meCalls = 0
  confirmCalls = []
  vi.clearAllMocks()
})
afterAll(() => server.close())

function GoTo({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(to)}>
      {label}
    </button>
  )
}

/** "Sair" sem o menu da conta. */
function SignOut() {
  const { logout, user } = useAuth()
  if (!user) return null
  return (
    <button type="button" onClick={logout}>
      sair da sessão
    </button>
  )
}

/** Uma escrita própria qualquer (PP-203), como a edição da própria conta. */
function OwnWrite() {
  const { writeOwnAccount, user } = useAuth()
  if (!user) return null
  return (
    <button
      type="button"
      onClick={() => void writeOwnAccount(async () => undefined, { deactivates: false })}
    >
      escrever a própria conta
    </button>
  )
}

function renderAt(path: string, { session = false, strict = false } = {}) {
  if (session) saveTokens({ accessToken: ACCESS, refreshToken: 'r1' })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const tree = (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <MainRoutes />
          {/* PP-258: "Minha conta" virou /meu-painel (Visão geral) — SecuritySection
          (destino de /conta) não mostra selo/aviso de e-mail. */}
          <GoTo to="/meu-painel" label="ir para a conta" />
          <GoTo to="/validar-email#tok-1" label="abrir o link" />
          <OwnWrite />
          <SignOut />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree)
}

function failWith(status: number, code?: string) {
  server.use(
    http.post('*/auth/email-verification/confirm', () => {
      confirmCalls.push({ body: null, authorization: null })
      return HttpResponse.json(
        { statusCode: status, message: 'technical detail from the server', ...(code && { code }) },
        { status },
      )
    }),
  )
}

describe('/validar-email (PP-248) — sem sessão', () => {
  it('confirma o token do fragmento e mostra o sucesso, sem mandar Authorization', async () => {
    renderAt('/validar-email#tok-1')

    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(confirmCalls).toEqual([{ body: { token: 'tok-1' }, authorization: null }])
    expect(screen.getByRole('link', { name: 'Ir para o login' })).toBeInTheDocument()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('PP-250: sem sessão, o sucesso avisa que um endereço novo passa a ser o de entrar', async () => {
    renderAt('/validar-email#tok-1')
    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Se este endereço substitui o e-mail anterior da sua conta, use-o para entrar a partir de agora.',
    )
  })

  it('PP-250: 409 EMAIL_TAKEN — outra conta ficou com o endereço; a troca não foi feita', async () => {
    failWith(409, 'EMAIL_TAKEN')
    renderAt('/validar-email#tok-1')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este e-mail já está em uso por outra conta.')
    expect(alert).toHaveTextContent(
      'A troca de e-mail não foi feita: o e-mail atual da conta continua valendo para entrar.',
    )
    expect(alert).not.toHaveTextContent('technical detail')
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('confirma UMA vez só, mesmo sob StrictMode (o link é de uso único)', async () => {
    renderAt('/validar-email#tok-1', { strict: true })
    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(confirmCalls).toHaveLength(1)
  })

  it('link sem token: não chama a API', async () => {
    renderAt('/validar-email')
    expect(await screen.findByRole('alert')).toHaveTextContent('Este link está incompleto')
    expect(confirmCalls).toHaveLength(0)
  })

  it('expirado: diz que expirou e como pedir outro', async () => {
    failWith(400, 'EMAIL_VERIFICATION_TOKEN_EXPIRED')
    renderAt('/validar-email#tok-1')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este link de validação expirou. Peça um novo link.')
    expect(alert).toHaveTextContent('Entre na sua conta e use o botão "Enviar link de validação"')
    // PP-250: o aviso do topo só existe com e-mail não validado ou troca
    // pendente — `/conta` também tem o botão, ao lado da troca pendente.
    expect(alert).toHaveTextContent('no aviso do topo do painel ou em Minha conta')
    expect(alert).not.toHaveTextContent('technical detail')
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('já usado: diz que o e-mail já está validado se foi a pessoa', async () => {
    failWith(400, 'EMAIL_VERIFICATION_TOKEN_USED')
    renderAt('/validar-email#tok-1')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este link de validação já foi usado. Se foi você quem o abriu, seu e-mail já está validado.',
    )
  })

  it.each([
    [
      'EMAIL_VERIFICATION_TOKEN_SUPERSEDED',
      'Um link de validação mais novo foi enviado depois deste. Use o link do e-mail mais recente.',
    ],
    [
      'EMAIL_VERIFICATION_ADDRESS_CHANGED',
      'O e-mail da conta mudou depois que este link foi enviado. Use o link enviado para o endereço novo.',
    ],
    [
      'EMAIL_VERIFICATION_TOKEN_INVALID',
      'Este link de validação não é válido. Confira se ele foi aberto inteiro, como veio no e-mail.',
    ],
  ])('%s: a mensagem do código', async (code, text) => {
    failWith(400, code)
    renderAt('/validar-email#tok-1')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(text)
    expect(alert).not.toHaveTextContent('technical detail')
  })

  it('400 sem código (validação do corpo): link inválido, não "dados não aceitos"', async () => {
    failWith(400)
    renderAt('/validar-email#tok-1')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este link de validação não é válido.',
    )
  })

  it('erro de rede: diz que faltou conexão e oferece tentar de novo', async () => {
    server.use(http.post('*/auth/email-verification/confirm', () => HttpResponse.error()))
    renderAt('/validar-email#tok-1')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sem conexão com a internet. Verifique sua rede e tente de novo.',
    )
    expect(notify.error).not.toHaveBeenCalled()

    server.resetHandlers()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
  })

  it('"já usado" depois de uma tentativa sem resposta: foi a tentativa anterior', async () => {
    server.use(http.post('*/auth/email-verification/confirm', () => HttpResponse.error()))
    renderAt('/validar-email#tok-1')
    await screen.findByRole('button', { name: 'Tentar de novo' })

    failWith(400, 'EMAIL_VERIFICATION_TOKEN_USED')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'provavelmente pela tentativa anterior',
    )
  })
})

describe('/validar-email (PP-248) — com sessão', () => {
  it('o aviso do painel some logo depois de validar', async () => {
    renderAt('/meu-painel', { session: true })
    expect(await screen.findByText(EMAIL_NOT_VERIFIED_TEXT)).toBeInTheDocument()
    // /meu-painel (Visão geral) mostra "Não validado" ao lado do e-mail.
    expect(screen.getByText('Não validado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'abrir o link' }))
    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir para o painel' })).toBeInTheDocument()
    // Entrada + releitura depois da confirmação (navegar não relê o perfil).
    await waitFor(() => expect(meCalls).toBe(2))

    fireEvent.click(screen.getByRole('button', { name: 'ir para a conta' }))
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()
    expect(screen.getByText('Validado')).toBeInTheDocument()
  })

  it('aberto direto com sessão guardada: espera a restauração e relê o /auth/me depois', async () => {
    renderAt('/validar-email#tok-1', { session: true })
    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(confirmCalls).toHaveLength(1)
    // Restauração + releitura depois da confirmação.
    await waitFor(() => expect(meCalls).toBe(2))

    fireEvent.click(screen.getByRole('button', { name: 'ir para a conta' }))
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()
  })

  it('trocar o e-mail da própria conta: o aviso volta com o /auth/me relido', async () => {
    emailVerified = true
    renderAt('/meu-painel', { session: true })
    expect(await screen.findByText('Validado')).toBeInTheDocument()
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()

    // A escrita trocou o e-mail: o servidor volta a dizer "não validado".
    emailVerified = false
    fireEvent.click(screen.getByRole('button', { name: 'escrever a própria conta' }))

    expect(await screen.findByText(EMAIL_NOT_VERIFIED_TEXT)).toBeInTheDocument()
    expect(screen.getByText('Não validado')).toBeInTheDocument()
  })
})

describe('/validar-email (PP-250) — confirmar uma troca de e-mail com sessão', () => {
  const revoked = () =>
    HttpResponse.json(
      { statusCode: 401, message: 'Token has been revoked', code: 'SESSION_REVOKED' },
      { status: 401 },
    )

  it('a troca confirmada encerra a sessão: a tela pede para entrar com o e-mail novo, e o login também', async () => {
    pendingEmail = 'novo@gav.com.br'
    let refreshCalls = 0
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        // Depois da confirmação, a API subiu o `tokenVersion` da conta.
        return confirmCalls.length > 0 ? revoked() : me()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/validar-email#tok-1', { session: true })

    expect(await screen.findByRole('heading', { name: 'E-mail alterado' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Por segurança, sua sessão foi encerrada. Entre de novo usando o e-mail novo.',
    )
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_changed')
    // O `SESSION_REVOKED` do /auth/me já prova: nada de refresh, nada de "expirou".
    expect(refreshCalls).toBe(0)

    fireEvent.click(screen.getByRole('link', { name: 'Ir para o login' }))
    expect(await screen.findByText(PASSWORD_MESSAGES.emailChanged)).toBeInTheDocument()
    expect(screen.queryByText(PASSWORD_MESSAGES.sessionExpired)).toBeNull()
  })

  it('401 sem prova no /auth/me: o refresh (em silêncio) é quem prova a revogação', async () => {
    pendingEmail = 'novo@gav.com.br'
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0
          ? HttpResponse.json({ statusCode: 401, message: 'Unauthorized' }, { status: 401 })
          : me()
      }),
      http.post('*/auth/refresh', () => revoked()),
    )
    renderAt('/validar-email#tok-1', { session: true })

    expect(await screen.findByRole('heading', { name: 'E-mail alterado' })).toBeInTheDocument()
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_changed')
  })

  it('a confirmação comum (sessão viva) segue como antes: "E-mail validado", com o painel', async () => {
    renderAt('/validar-email#tok-1', { session: true })
    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir para o painel' })).toBeInTheDocument()
    expect(getTokens()).not.toBeNull()
    // Com sessão viva, nada do aviso de troca para quem está sem sessão.
    expect(screen.getByRole('status')).not.toHaveTextContent('substitui o e-mail anterior')
  })

  it('"já usado" depois de uma tentativa sem resposta que APLICOU a troca: "E-mail alterado", não "expirou"', async () => {
    pendingEmail = 'novo@gav.com.br'
    let refreshCalls = 0
    server.use(
      // A primeira tentativa chegou ao servidor (troca aplicada, `tokenVersion`
      // subiu), mas a resposta se perdeu.
      http.post('*/auth/email-verification/confirm', () => HttpResponse.error()),
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0 ? revoked() : me()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/validar-email#tok-1', { session: true })
    await screen.findByRole('button', { name: 'Tentar de novo' })

    failWith(400, 'EMAIL_VERIFICATION_TOKEN_USED')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByRole('heading', { name: 'E-mail alterado' })).toBeInTheDocument()
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_changed')
    expect(refreshCalls).toBe(0)
    expect(screen.queryByText(/Seu e-mail está validado/)).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Ir para o login' }))
    expect(await screen.findByText(PASSWORD_MESSAGES.emailChanged)).toBeInTheDocument()
    expect(screen.queryByText(PASSWORD_MESSAGES.sessionExpired)).toBeNull()
  })

  it('SESSION_REVOKED SEM troca pendente: não é "e-mail alterado" — segue o caminho normal', async () => {
    // Nenhuma troca pendente na tela: a revogação veio de outra subida do
    // `tokenVersion` (senha, acessos…), não da confirmação.
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0 ? revoked() : me()
      }),
      http.post('*/auth/refresh', () => revoked()),
    )
    renderAt('/validar-email#tok-1', { session: true })

    expect(await screen.findByRole('heading', { name: 'E-mail validado' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'E-mail alterado' })).toBeNull()
    await waitFor(() => expect(getTokens()).toBeNull())
    expect(readEndReason()).toBe('session_revoked')
  })

  it('troca pendente e /auth/me sem resposta: tenta o portão de novo e prova a troca, sem refresh nem "expirou"', async () => {
    pendingEmail = 'novo@gav.com.br'
    let refreshCalls = 0
    let afterConfirm = 0
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        if (confirmCalls.length === 0) return me()
        afterConfirm++
        return afterConfirm === 1
          ? HttpResponse.json({ statusCode: 503, message: 'down' }, { status: 503 })
          : revoked()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/validar-email#tok-1', { session: true })

    expect(await screen.findByRole('heading', { name: 'E-mail alterado' })).toBeInTheDocument()
    expect(afterConfirm).toBe(2)
    expect(refreshCalls).toBe(0)
    expect(readEndReason()).toBe('email_changed')
  })

  it('troca pendente, confirmação ACEITA e /auth/me sem resposta duas vezes: encerra com o aviso NEUTRO (o link pode ser de outra conta), sem "expirou"', async () => {
    pendingEmail = 'novo@gav.com.br'
    let refreshCalls = 0
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0
          ? HttpResponse.json({ statusCode: 503, message: 'down' }, { status: 503 })
          : me()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/validar-email#tok-1', { session: true })

    // O 204 não prova que o link era DESTA conta: sem a revogação vista, nada
    // de "E-mail alterado… entre com o e-mail novo".
    expect(await screen.findByRole('heading', { name: 'Link confirmado' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(PASSWORD_MESSAGES.emailChangeUnconfirmed)
    expect(screen.queryByRole('heading', { name: 'E-mail alterado' })).toBeNull()
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_change_unconfirmed')
    expect(refreshCalls).toBe(0)
  })

  it('troca pendente, "já usado" SEM tentativa anterior e /auth/me sem resposta: não há prova — a sessão fica', async () => {
    pendingEmail = 'novo@gav.com.br'
    let refreshCalls = 0
    failWith(400, 'EMAIL_VERIFICATION_TOKEN_USED')
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0
          ? HttpResponse.json({ statusCode: 503, message: 'down' }, { status: 503 })
          : me()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/validar-email#tok-1', { session: true })

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'E-mail alterado' })).toBeNull()
    expect(getTokens()).not.toBeNull()
    expect(refreshCalls).toBe(0)
    expect(readEndReason()).not.toBe('expired')
  })

  it('troca pendente, "já usado" SEM tentativa anterior e sessão revogada: aviso neutro, não "E-mail alterado"', async () => {
    pendingEmail = 'novo@gav.com.br'
    failWith(400, 'EMAIL_VERIFICATION_TOKEN_USED')
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0 ? revoked() : me()
      }),
      http.post('*/auth/refresh', () => revoked()),
    )
    renderAt('/validar-email#tok-1', { session: true })

    expect(await screen.findByText(PASSWORD_MESSAGES.emailChangeUnconfirmed)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'E-mail alterado' })).toBeNull()
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_change_unconfirmed')
  })

  it('troca pendente, "já usado" DEPOIS de uma tentativa sem resposta e /auth/me sem resposta: encerra com o aviso neutro, como o sucesso', async () => {
    pendingEmail = 'novo@gav.com.br'
    server.use(
      http.post('*/auth/email-verification/confirm', () => {
        confirmCalls.push({ body: null, authorization: null })
        return HttpResponse.error()
      }),
      http.get('*/auth/me', () => {
        meCalls++
        return confirmCalls.length > 0
          ? HttpResponse.json({ statusCode: 503, message: 'down' }, { status: 503 })
          : me()
      }),
      http.post('*/auth/refresh', () => revoked()),
    )
    renderAt('/validar-email#tok-1', { session: true })
    await screen.findByRole('button', { name: 'Tentar de novo' })

    failWith(400, 'EMAIL_VERIFICATION_TOKEN_USED')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByText(PASSWORD_MESSAGES.emailChangeUnconfirmed)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'E-mail alterado' })).toBeNull()
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_change_unconfirmed')
  })
})

describe('aviso do topo com troca pendente: a volta para a aba (PP-250)', () => {
  const revoked = () =>
    HttpResponse.json(
      { statusCode: 401, message: 'Token has been revoked', code: 'SESSION_REVOKED' },
      { status: 401 },
    )

  it('troca pendente e sessão revogada ao voltar: aviso neutro — não afirma o "e-mail novo", nem "expirou"', async () => {
    pendingEmail = 'novo@gav.com.br'
    emailVerified = true
    let confirmedElsewhere = false
    let refreshCalls = 0
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return confirmedElsewhere ? revoked() : me()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/meu-painel', { session: true })
    await screen.findByRole('region', { name: 'Aviso de troca de e-mail pendente' })

    confirmedElsewhere = true
    fireEvent.focus(window)

    // O `SESSION_REVOKED` sai também de acessos, vínculos ou senha: sem a
    // prova da confirmação, o e-mail novo pode ainda não valer.
    expect(await screen.findByText(PASSWORD_MESSAGES.emailChangeUnconfirmed)).toBeInTheDocument()
    expect(
      screen.getByText(
        'Sua sessão foi encerrada. Se você confirmou o e-mail novo, entre com ele; se não, use o e-mail atual.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(PASSWORD_MESSAGES.emailChanged)).toBeNull()
    expect(screen.queryByText(PASSWORD_MESSAGES.sessionExpired)).toBeNull()
    expect(getTokens()).toBeNull()
    expect(readEndReason()).toBe('email_change_unconfirmed')
    expect(refreshCalls).toBe(0)
  })

  it('sem resposta do /auth/me ao voltar: a sessão fica', async () => {
    pendingEmail = 'novo@gav.com.br'
    emailVerified = true
    let down = false
    let refreshCalls = 0
    server.use(
      http.get('*/auth/me', () => {
        meCalls++
        return down
          ? HttpResponse.json({ statusCode: 503, message: 'down' }, { status: 503 })
          : me()
      }),
      http.post('*/auth/refresh', () => {
        refreshCalls++
        return revoked()
      }),
    )
    renderAt('/meu-painel', { session: true })
    await screen.findByRole('region', { name: 'Aviso de troca de e-mail pendente' })
    const before = meCalls

    down = true
    fireEvent.focus(window)

    // As duas sondagens do portão, e nada mais.
    await waitFor(() => expect(meCalls).toBe(before + 2))
    expect(screen.getByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    expect(getTokens()).not.toBeNull()
    expect(refreshCalls).toBe(0)
    expect(readEndReason()).not.toBe('expired')
  })
})

describe('"Link enviado para" é da sessão (PP-248)', () => {
  it('sair e entrar de novo na mesma conta: o retorno do envio anterior não volta', async () => {
    pendingEmail = 'novo@gav.com.br'
    emailVerified = true
    server.use(
      http.post('*/auth/email-verification', () => HttpResponse.json({ expiresInHours: 24 })),
    )
    const first = renderAt('/grant-requests', { session: true })
    const region = await screen.findByRole('region', { name: 'Aviso de troca de e-mail pendente' })
    fireEvent.click(within(region).getByRole('button', { name: 'Enviar link de validação' }))
    const sent = 'Link enviado para novo@gav.com.br. O link vale por 24 horas.'
    expect(await screen.findByText(sent)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'sair da sessão' }))
    await waitFor(() => expect(getTokens()).toBeNull())
    first.unmount()

    // Nova entrada da mesma conta (mesma aba, mesmo módulo).
    renderAt('/grant-requests', { session: true })
    await screen.findByRole('region', { name: 'Aviso de troca de e-mail pendente' })
    expect(screen.queryByText(/Link enviado para/)).toBeNull()
  })
})
