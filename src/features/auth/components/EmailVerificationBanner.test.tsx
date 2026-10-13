import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../../../routes'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
  testAuthValue,
} from '../../../test/renderWithProviders'
import { AuthContext } from '../context/auth-context'
import { notify } from '../../../components/@core/CustomToast'
import { ApiError } from '../../../lib/api/api-error'
import { httpError } from '../../../lib/errors'
import { requestEmailVerificationApi } from '../api/auth-api'
import { clearEmailBannerDismissal } from '../email-verification'
import { clearResendFeedbacks } from '../hooks/resend-email-verification-store'
import { waitUntilText } from '../hooks/use-resend-email-verification'
import type { User } from '../types/auth.types'
import {
  EMAIL_MISSING_TEXT,
  EMAIL_NOT_VERIFIED_TEXT,
  EmailVerificationBanner,
} from './EmailVerificationBanner'

vi.mock('../api/auth-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/auth-api')>()),
  requestEmailVerificationApi: vi.fn(),
}))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Uma tela autenticada qualquer, trocada por um marcador: aqui só importa que
// o aviso está no layout, por cima de QUALQUER página.
vi.mock('../../../pages/GrantRequests', () => ({
  GrantRequests: () => <h1>Solicitações de permissão</h1>,
}))

function unverifiedUser(overrides: Partial<User> = {}): User {
  return paganaUser({
    id: 'u-1',
    pagana: false,
    permissions: ['canManageUsers', 'canApproveGrantRequests'],
    email: 'ana@gav.com.br',
    emailVerified: false,
    emailVerifiedAt: null,
    ...overrides,
  })
}

const BUTTON = { name: 'Enviar link de validação' }

const PENDING_TEXT =
  'Confirme o novo e-mail (novo@gav.com.br) para concluir a troca. Até lá, o e-mail atual continua valendo para entrar.'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requestEmailVerificationApi).mockReset()
})

describe('EmailVerificationBanner — em toda tela autenticada (PP-248)', () => {
  it.each(['/grant-requests', '/conta', '/no-access'])(
    'aparece em %s com o e-mail não validado',
    async (path) => {
      renderWithProviders(<MainRoutes />, {
        user: unverifiedUser(path === '/no-access' ? { permissions: [] } : {}),
        initialEntries: [path],
      })
      expect(await screen.findByText(EMAIL_NOT_VERIFIED_TEXT)).toBeInTheDocument()
      expect(screen.getByRole('button', BUTTON)).toBeEnabled()
    },
  )

  it('não aparece com o e-mail validado', async () => {
    renderWithProviders(<MainRoutes />, {
      user: unverifiedUser({ emailVerified: true, emailVerifiedAt: '2026-10-01T00:00:00.000Z' }),
      initialEntries: ['/grant-requests'],
    })
    expect(
      await screen.findByRole('heading', { name: 'Solicitações de permissão' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()
  })

  it('não aparece enquanto o `/auth/me` não disse nada (usuário só do token)', async () => {
    renderWithProviders(<MainRoutes />, {
      user: unverifiedUser({ emailVerified: undefined, emailVerifiedAt: undefined }),
      initialEntries: ['/grant-requests'],
    })
    expect(
      await screen.findByRole('heading', { name: 'Solicitações de permissão' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Aviso de e-mail não validado' })).toBeNull()
  })

  it.each([
    ['desligada', false],
    ['ausente (API anterior)', undefined],
  ])(
    'PP-248: validação %s no ambiente — nada de aviso, nem com troca pendente',
    async (_l, enabled) => {
      renderWithProviders(<MainRoutes />, {
        user: unverifiedUser({
          emailVerificationEnabled: enabled,
          pendingEmail: 'novo@gav.com.br',
        }),
        initialEntries: ['/grant-requests'],
      })
      expect(
        await screen.findByRole('heading', { name: 'Solicitações de permissão' }),
      ).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: /Aviso de/ })).toBeNull()
      expect(screen.queryByRole('button', BUTTON)).toBeNull()
    },
  )

  it('validação DESLIGADA, conta SEM e-mail: o pedido de cadastro continua (não depende da validação), sem botão', () => {
    renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser({ email: null, emailVerificationEnabled: false }),
    })
    expect(screen.getByText(EMAIL_MISSING_TEXT)).toBeInTheDocument()
    expect(screen.queryByRole('button', BUTTON)).toBeNull()
  })

  it('sem e-mail: pede o cadastro a um administrador, sem botão', () => {
    renderWithProviders(<EmailVerificationBanner />, { user: unverifiedUser({ email: null }) })
    expect(screen.getByText(EMAIL_MISSING_TEXT)).toBeInTheDocument()
    expect(screen.queryByRole('button', BUTTON)).toBeNull()
  })
})

describe('EmailVerificationBanner — reenviar o link', () => {
  it('envia, mostra o endereço e a validade, e desliga o botão', async () => {
    vi.mocked(requestEmailVerificationApi).mockResolvedValue({
      message: 'ok',
      expiresInHours: 24,
    })
    renderWithProviders(<EmailVerificationBanner />, { user: unverifiedUser() })

    fireEvent.click(screen.getByRole('button', BUTTON))

    expect(
      await screen.findByText('Link enviado para ana@gav.com.br. O link vale por 24 horas.'),
    ).toBeInTheDocument()
    expect(requestEmailVerificationApi).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('religa o botão quando a espera acaba', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.mocked(requestEmailVerificationApi).mockResolvedValue({ expiresInHours: 24 })
      renderWithProviders(<EmailVerificationBanner />, { user: unverifiedUser() })
      fireEvent.click(screen.getByRole('button', BUTTON))
      await screen.findByText(/Link enviado para/)
      expect(screen.getByRole('button', BUTTON)).toBeDisabled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(61_000)
      })
      expect(screen.getByRole('button', BUTTON)).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('429 com Retry-After: diz quanto esperar e desliga o botão', async () => {
    vi.mocked(requestEmailVerificationApi).mockRejectedValue(
      new ApiError({
        op: 'auth.emailVerificationRequest',
        status: 429,
        userMessage: 'x',
        technicalMessage: 'Too Many Requests',
        retryAfterSeconds: 120,
      }),
    )
    renderWithProviders(<EmailVerificationBanner />, { user: unverifiedUser() })

    fireEvent.click(screen.getByRole('button', BUTTON))

    const alert = await screen.findByRole('alert')
    // O horário (não "N minutos"): o texto fica a espera inteira na tela.
    expect(alert).toHaveTextContent(
      /^Você já pediu muitos links de validação na última hora\. Aguarde até \d{2}:\d{2} e tente de novo\.$/,
    )
    expect(alert).not.toHaveTextContent('Too Many Requests')
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('429 sem Retry-After: o texto do catálogo para a operação', async () => {
    vi.mocked(requestEmailVerificationApi).mockRejectedValue(
      httpError('auth.emailVerificationRequest', 429, { technicalMessage: 'ThrottlerException' }),
    )
    renderWithProviders(<EmailVerificationBanner />, { user: unverifiedUser() })

    fireEvent.click(screen.getByRole('button', BUTTON))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você já pediu muitos links de validação na última hora. Aguarde um pouco e tente de novo.',
    )
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()
  })

  it.each([
    [409, 'EMAIL_ALREADY_VERIFIED', 'Seu e-mail já está validado.'],
    [
      422,
      'EMAIL_VERIFICATION_NO_EMAIL',
      'Sua conta não tem e-mail cadastrado, então não há para onde enviar o link.',
    ],
  ])('%i %s: mostra o texto e relê o perfil', async (status, code, text) => {
    vi.mocked(requestEmailVerificationApi).mockRejectedValue(
      httpError('auth.emailVerificationRequest', status, { technicalMessage: 'raw', code }),
    )
    const refreshProfile = vi.fn(async () => {})
    renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser(),
      auth: { refreshProfile },
    })

    fireEvent.click(screen.getByRole('button', BUTTON))

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(refreshProfile).toHaveBeenCalledTimes(1)
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('outro erro: um toast só, com o texto do catálogo', async () => {
    vi.mocked(requestEmailVerificationApi).mockRejectedValue(
      httpError('auth.emailVerificationRequest', 400, { technicalMessage: 'Bad Request' }),
    )
    renderWithProviders(<EmailVerificationBanner />, { user: unverifiedUser() })

    fireEvent.click(screen.getByRole('button', BUTTON))

    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(notify.error).toHaveBeenCalledWith(
      'Enviar link de validação',
      'Alguns dados enviados não foram aceitos. Revise e tente de novo.',
    )
    expect(screen.getByRole('button', BUTTON)).toBeEnabled()
  })
})

describe('EmailVerificationBanner — troca de e-mail pendente (PP-250)', () => {
  const verifiedWithPending = (overrides: Partial<User> = {}) =>
    unverifiedUser({
      emailVerified: true,
      emailVerifiedAt: '2026-10-01T00:00:00.000Z',
      pendingEmail: 'novo@gav.com.br',
      ...overrides,
    })

  it('aparece com o e-mail atual JÁ validado, falando do endereço novo', async () => {
    renderWithProviders(<MainRoutes />, {
      user: verifiedWithPending(),
      initialEntries: ['/grant-requests'],
    })
    const region = await screen.findByRole('region', { name: 'Aviso de troca de e-mail pendente' })
    expect(region).toHaveTextContent(PENDING_TEXT)
    expect(region).not.toHaveTextContent(EMAIL_NOT_VERIFIED_TEXT)
    expect(screen.getByRole('button', BUTTON)).toBeEnabled()
  })

  it('com o atual não validado também: o texto é o da troca (o link vai para o novo)', () => {
    renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser({ pendingEmail: 'novo@gav.com.br' }),
    })
    expect(screen.getByText(PENDING_TEXT)).toBeInTheDocument()
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()
  })

  it('reenviar diz que o link foi para o endereço PENDENTE, não para o atual', async () => {
    vi.mocked(requestEmailVerificationApi).mockResolvedValue({ expiresInHours: 24 })
    renderWithProviders(<EmailVerificationBanner />, { user: verifiedWithPending() })

    fireEvent.click(screen.getByRole('button', BUTTON))

    expect(
      await screen.findByText('Link enviado para novo@gav.com.br. O link vale por 24 horas.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/ana@gav\.com\.br/)).toBeNull()
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()
  })

  it('em /meu-painel, os dois botões são um só: clicar em um desliga o outro e os dois mostram o retorno', async () => {
    let answer: (value: { expiresInHours: number }) => void = () => {}
    vi.mocked(requestEmailVerificationApi).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    renderWithProviders(<MainRoutes />, {
      user: verifiedWithPending(),
      // PP-258: /conta agora redireciona para a aba de Segurança, que não
      // mostra o aviso de página — o selo/aviso ficam em /meu-painel (Visão
      // geral), ver OverviewSection.
      initialEntries: ['/meu-painel'],
    })
    const notice = await screen.findByTestId('pending-email-notice')
    const region = screen.getByRole('region', { name: 'Aviso de troca de e-mail pendente' })
    const [top, inNotice] = [
      within(region).getByRole('button', BUTTON),
      within(notice).getByRole('button', BUTTON),
    ]

    fireEvent.click(top)
    // Em voo: o do aviso de troca já não pede outro link.
    await waitFor(() =>
      expect(within(notice).getByRole('button', { name: 'Enviando...' })).toBeDisabled(),
    )
    fireEvent.click(within(notice).getByRole('button', { name: 'Enviando...' }))

    await act(async () => answer({ expiresInHours: 24 }))
    const sent = 'Link enviado para novo@gav.com.br. O link vale por 24 horas.'
    expect(await within(region).findByText(sent)).toBeInTheDocument()
    expect(within(notice).getByText(sent)).toBeInTheDocument()
    expect(within(region).getByRole('button', BUTTON)).toBeDisabled()
    expect(within(notice).getByRole('button', BUTTON)).toBeDisabled()
    // Na espera, clicar no outro também não sai: um pedido só.
    fireEvent.click(within(notice).getByRole('button', BUTTON))
    expect(requestEmailVerificationApi).toHaveBeenCalledTimes(1)
    expect(inNotice).toBeDisabled()
  })

  it('PP-248: o destino mudou depois do envio (outra troca pedida): o "Link enviado" velho some', async () => {
    vi.mocked(requestEmailVerificationApi).mockResolvedValue({ expiresInHours: 24 })
    const queryClient = createTestQueryClient()
    const withUser = (user: User) => (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={testAuthValue(user)}>
          <EmailVerificationBanner />
        </AuthContext.Provider>
      </QueryClientProvider>
    )
    const { rerender } = render(withUser(verifiedWithPending()))
    fireEvent.click(screen.getByRole('button', BUTTON))
    const sent = 'Link enviado para novo@gav.com.br. O link vale por 24 horas.'
    expect(await screen.findByText(sent)).toBeInTheDocument()

    // Outro administrador pediu outro endereço: o link anterior não vale mais.
    rerender(withUser(verifiedWithPending({ pendingEmail: 'outro@gav.com.br' })))
    expect(screen.getByText(/Confirme o novo e-mail \(outro@gav\.com\.br\)/)).toBeInTheDocument()
    expect(screen.queryByText(/Link enviado para/)).toBeNull()

    // De volta ao mesmo destino (mesma conta): o retorno era dele.
    rerender(withUser(verifiedWithPending()))
    expect(screen.getByText(sent)).toBeInTheDocument()
  })

  it('PP-248: o pedido em voo no "Sair" não escreve o "Link enviado" na sessão seguinte, mas a espera de 60 s fica', async () => {
    let answer: (value: { expiresInHours: number }) => void = () => {}
    vi.mocked(requestEmailVerificationApi).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    const queryClient = createTestQueryClient()
    const withUser = (user: User) => (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={testAuthValue(user)}>
          <EmailVerificationBanner />
        </AuthContext.Provider>
      </QueryClientProvider>
    )
    const { rerender } = render(withUser(verifiedWithPending()))
    fireEvent.click(screen.getByRole('button', BUTTON))
    await waitFor(() => expect(requestEmailVerificationApi).toHaveBeenCalledTimes(1))

    // "Sair" com o POST em voo; a resposta chega depois.
    act(() => clearResendFeedbacks())
    await act(async () => answer({ expiresInHours: 24 }))

    // Entra de novo (a mesma conta): nada de retorno da sessão anterior. O
    // link saiu, porém — um clique agora o invalidaria: o botão espera, e
    // diz até quando.
    rerender(withUser(verifiedWithPending()))
    expect(screen.queryByText(/Link enviado para/)).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Aguarde até \d{2}:\d{2} para pedir outro link\.$/,
    )
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()
    fireEvent.click(screen.getByRole('button', BUTTON))
    expect(requestEmailVerificationApi).toHaveBeenCalledTimes(1)
  })

  it('PP-248: a espera é dita como horário (minuto de cima), que não envelhece', () => {
    expect(waitUntilText(new Date(2026, 9, 13, 14, 31, 20).getTime())).toBe(
      'Aguarde até 14:32 para pedir outro link.',
    )
    expect(waitUntilText(new Date(2026, 9, 13, 9, 5, 0).getTime())).toBe(
      'Aguarde até 09:05 para pedir outro link.',
    )
  })

  it('PP-248: na espera do 429, sem retorno visível (destino novo), o botão desligado diz quanto falta', async () => {
    vi.mocked(requestEmailVerificationApi).mockRejectedValue(
      new ApiError({
        op: 'auth.emailVerificationRequest',
        status: 429,
        userMessage: 'x',
        technicalMessage: 'Too Many Requests',
        retryAfterSeconds: 2400,
      }),
    )
    const queryClient = createTestQueryClient()
    const withUser = (user: User) => (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={testAuthValue(user)}>
          <EmailVerificationBanner />
        </AuthContext.Provider>
      </QueryClientProvider>
    )
    const { rerender } = render(withUser(verifiedWithPending()))
    fireEvent.click(screen.getByRole('button', BUTTON))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Aguarde até \d{2}:\d{2} e tente de novo\./,
    )

    // Outra troca pedida: o retorno do 429 era do destino anterior e some,
    // mas a espera (da conta) continua — e se explica.
    rerender(withUser(verifiedWithPending({ pendingEmail: 'outro@gav.com.br' })))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Aguarde até \d{2}:\d{2} para pedir outro link\.$/,
    )
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()

    // Nova sessão (o retorno foi esquecido): a mesma explicação.
    act(() => clearResendFeedbacks())
    rerender(withUser(verifiedWithPending()))
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Aguarde até \d{2}:\d{2} para pedir outro link\.$/,
    )
    expect(screen.getByRole('button', BUTTON)).toBeDisabled()
  })

  it('fechar esconde o aviso da troca até a próxima sessão', () => {
    renderWithProviders(<EmailVerificationBanner />, { user: verifiedWithPending() })
    fireEvent.click(
      screen.getByRole('button', { name: 'Fechar aviso de troca de e-mail pendente' }),
    )
    expect(screen.queryByRole('region', { name: 'Aviso de troca de e-mail pendente' })).toBeNull()
    clearEmailBannerDismissal()
  })

  it('sem e-mail atual: o texto é o do cadastro do primeiro endereço, com o botão', () => {
    renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser({ email: null, pendingEmail: 'novo@gav.com.br' }),
    })
    expect(
      screen.getByText('Confirme o e-mail novo@gav.com.br para concluir o cadastro do seu acesso.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/e-mail atual/)).toBeNull()
    expect(screen.getByRole('button', BUTTON)).toBeEnabled()
  })

  it('sem troca pendente e com o e-mail validado: nada', () => {
    renderWithProviders(<EmailVerificationBanner />, {
      user: verifiedWithPending({ pendingEmail: null }),
    })
    expect(screen.queryByRole('region')).toBeNull()
  })
})

describe('EmailVerificationBanner — fechar e voltar para a aba', () => {
  it('fechar esconde até a próxima sessão, não para sempre', () => {
    const user = unverifiedUser()
    const first = renderWithProviders(<EmailVerificationBanner />, { user })
    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso de e-mail não validado' }))
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()
    first.unmount()

    // Mesma sessão (recarregou a página): continua fechado.
    const second = renderWithProviders(<EmailVerificationBanner />, { user })
    expect(screen.queryByText(EMAIL_NOT_VERIFIED_TEXT)).toBeNull()
    second.unmount()

    // Outra conta na mesma aba: o fechamento não vale para ela.
    const other = renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser({ id: 'u-2' }),
    })
    expect(screen.getByText(EMAIL_NOT_VERIFIED_TEXT)).toBeInTheDocument()
    other.unmount()

    // Fim da sessão (o teardown do AuthProvider apaga a marca): volta.
    clearEmailBannerDismissal()
    renderWithProviders(<EmailVerificationBanner />, { user })
    expect(screen.getByText(EMAIL_NOT_VERIFIED_TEXT)).toBeInTheDocument()
  })

  it('ao voltar para a aba, relê o perfil (validou em outra aba)', () => {
    const refreshProfile = vi.fn(async () => {})
    renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser(),
      auth: { refreshProfile },
    })
    fireEvent.focus(window)
    expect(refreshProfile).toHaveBeenCalledTimes(1)
    // Não a cada foco: no máximo uma vez a cada 30 s.
    fireEvent.focus(window)
    expect(refreshProfile).toHaveBeenCalledTimes(1)
  })

  it('com troca pendente, a volta para a aba relê pelo caminho da confirmação (sem refresh "expirou")', () => {
    const refreshProfile = vi.fn(async () => {})
    const settleSessionAfterEmailConfirm = vi.fn(async () => 'alive' as const)
    renderWithProviders(<EmailVerificationBanner />, {
      user: unverifiedUser({
        emailVerified: true,
        emailVerifiedAt: '2026-10-01T00:00:00.000Z',
        pendingEmail: 'novo@gav.com.br',
      }),
      auth: { refreshProfile, settleSessionAfterEmailConfirm },
    })
    fireEvent.focus(window)
    expect(settleSessionAfterEmailConfirm).toHaveBeenCalledTimes(1)
    // Sem a prova da página: a sessão só acaba com o `SESSION_REVOKED`.
    expect(settleSessionAfterEmailConfirm).toHaveBeenCalledWith()
    expect(refreshProfile).not.toHaveBeenCalled()
    // O mesmo limite de uma vez a cada 30 s.
    fireEvent.focus(window)
    expect(settleSessionAfterEmailConfirm).toHaveBeenCalledTimes(1)
  })
})
