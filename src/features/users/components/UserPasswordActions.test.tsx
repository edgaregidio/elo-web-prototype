import { useState } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MutationCache, QueryClient } from '@tanstack/react-query'
import { queryClient as productionQueryClient } from '../../../lib/query/query-client'
import { API_CODE_MESSAGES } from '../../../lib/errors/sharedMessages'
import {
  createTestQueryClient,
  paganaUser,
  renderWithProviders,
} from '../../../test/renderWithProviders'
import { UserPasswordActions } from './UserPasswordActions'
import { getUser, issueTemporaryPassword, requirePasswordChange } from '../api/users-api'
import { listAudit, type AuditEntry } from '../../audit/api/audit-api'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import type { User } from '../types/user.types'

vi.mock('../api/users-api', () => ({
  requirePasswordChange: vi.fn(),
  issueTemporaryPassword: vi.fn(),
  getUser: vi.fn(() =>
    Promise.resolve({ id: 'admin-1', name: 'Ana Admin', login: 'ana@gav.com.br' }),
  ),
}))
vi.mock('../../audit/api/audit-api', () => ({ listAudit: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const TEMP = 'Xk7mPq2Rz9Ab'

const target = (overrides: Partial<User> = {}): User => ({
  id: 'target-1',
  login: 'op@gav.com.br',
  name: 'Operador',
  email: null,
  roleId: 'r',
  role: 'PARTNER_OPERATOR',
  permissions: [],
  establishmentId: 'e-1',
  active: true,
  mustChangePassword: false,
  temporaryPasswordExpiresAt: null,
  temporaryPasswordExpiresInSeconds: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const admin = (permissions = ['canManageUsers']) => paganaUser({ id: 'admin-1', permissions })

const apiError = (status: number, code?: string) =>
  new ApiError({ message: `status ${status}`, status, code })

describe('UserPasswordActions (PP-46)', () => {
  beforeEach(() => {
    vi.mocked(listAudit).mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })
    Object.assign(navigator, { clipboard: { writeText: vi.fn(() => Promise.resolve()) } })
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('não aparece sem canManageUsers', () => {
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin([]) })
    expect(screen.queryByText('Senha e acesso')).toBeNull()
  })

  it('na própria conta mostra só o aviso de Minha conta', () => {
    renderWithProviders(<UserPasswordActions user={target({ id: 'admin-1' })} />, { user: admin() })
    expect(screen.queryByRole('button', { name: /Exigir nova senha/ })).toBeNull()
    expect(
      screen.getByText(/Para trocar a sua própria senha, use a troca de senha da sua conta\./),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir Segurança' })).toHaveAttribute(
      'href',
      '/meu-painel/seguranca',
    )
  })

  it('mostra os badges de estado', () => {
    const future = new Date(Date.now() + 3600_000).toISOString()
    const { unmount } = renderWithProviders(
      <UserPasswordActions
        user={target({
          mustChangePassword: true,
          temporaryPasswordExpiresAt: future,
          temporaryPasswordExpiresInSeconds: 3600,
        })}
      />,
      { user: admin() },
    )
    expect(screen.getByText('Troca de senha pendente')).toBeInTheDocument()
    expect(screen.getByText(/Senha temporária válida até/)).toBeInTheDocument()
    unmount()
    renderWithProviders(
      <UserPasswordActions
        user={target({
          temporaryPasswordExpiresAt: '2020-01-01T00:00:00.000Z',
          temporaryPasswordExpiresInSeconds: 0,
        })}
      />,
      { user: admin() },
    )
    expect(screen.getByText('Senha temporária expirada')).toBeInTheDocument()
  })

  it('o badge vira "expirada" quando a validade passa, sem remontar', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const expiresAt = new Date(Date.now() + 60_000).toISOString()
      renderWithProviders(
        <UserPasswordActions
          user={target({
            temporaryPasswordExpiresAt: expiresAt,
            temporaryPasswordExpiresInSeconds: 60,
          })}
        />,
        {
          user: admin(),
        },
      )
      expect(screen.getByText(/Senha temporária válida até/)).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(61_000)
      })
      expect(screen.getByText('Senha temporária expirada')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('validade que chega já vencida (refetch) mostra "expirada", sem esperar um timer longo', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const mountedAt = Date.now()
      let setUser: (user: User) => void = () => {}
      function Harness() {
        const [user, set] = useState(() => target())
        setUser = set
        return <UserPasswordActions user={user} />
      }
      renderWithProviders(<Harness />, { user: admin() })
      // A página fica aberta 2 h; o refetch (foco da janela) traz uma
      // resposta fresca do servidor dizendo que já venceu (0 s restantes).
      act(() => {
        vi.setSystemTime(mountedAt + 2 * 3600_000)
      })
      act(() => {
        setUser(
          target({
            temporaryPasswordExpiresAt: new Date(mountedAt + 3600_000).toISOString(),
            temporaryPasswordExpiresInSeconds: 0,
          }),
        )
      })
      act(() => {
        vi.advanceTimersByTime(0)
      })
      expect(screen.queryByText(/Senha temporária válida até/)).toBeNull()
      expect(screen.getByText('Senha temporária expirada')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('aba que volta do segundo plano (timer atrasado) reavalia a validade no foco', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const expiresAt = new Date(Date.now() + 60_000).toISOString()
      renderWithProviders(
        <UserPasswordActions
          user={target({
            temporaryPasswordExpiresAt: expiresAt,
            temporaryPasswordExpiresInSeconds: 60,
          })}
        />,
        { user: admin() },
      )
      expect(screen.getByText(/Senha temporária válida até/)).toBeInTheDocument()
      // A máquina dormiu: o relógio andou 2 h, mas nenhum timer disparou.
      vi.setSystemTime(Date.now() + 2 * 3600_000)
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })
      expect(screen.getByText('Senha temporária expirada')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('validade inválida (número não-finito) não agenda timer em laço, e o selo não afirma "expirada"', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const { unmount } = renderWithProviders(<UserPasswordActions user={target()} />, {
        user: admin(),
      })
      const baseline = vi.getTimerCount()
      unmount()
      renderWithProviders(
        <UserPasswordActions
          user={target({
            temporaryPasswordExpiresAt: '2020-01-01T00:00:00.000Z',
            temporaryPasswordExpiresInSeconds: NaN,
          })}
        />,
        { user: admin() },
      )
      // Nenhum timer além dos que a tela já tem sem validade; e o tempo anda
      // sem disparo em laço.
      expect(vi.getTimerCount()).toBeLessThanOrEqual(baseline)
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      // Sem a validade do servidor, o selo não pode afirmar "expirada" (o
      // valor NaN não diz que a senha venceu, só que esta tela não sabe).
      expect(screen.queryByText('Senha temporária expirada')).toBeNull()
      expect(screen.getByText(/Senha temporária com validade até/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('validade do servidor ausente (ausente ou null): selo neutro com a data, nunca "expirada"', () => {
    const expiresAt = new Date(Date.now() + 3600_000).toISOString()
    const { unmount } = renderWithProviders(
      <UserPasswordActions
        user={target({
          temporaryPasswordExpiresAt: expiresAt,
          temporaryPasswordExpiresInSeconds: undefined,
        })}
      />,
      { user: admin() },
    )
    expect(screen.getByText(/Senha temporária com validade até/)).toBeInTheDocument()
    expect(screen.queryByText('Senha temporária expirada')).toBeNull()
    unmount()

    renderWithProviders(
      <UserPasswordActions
        user={target({
          temporaryPasswordExpiresAt: expiresAt,
          temporaryPasswordExpiresInSeconds: null,
        })}
      />,
      { user: admin() },
    )
    expect(screen.getByText(/Senha temporária com validade até/)).toBeInTheDocument()
  })

  it('data de validade ilegível: selo neutro, sem "válida" nem "Invalid Date"', () => {
    renderWithProviders(
      <UserPasswordActions
        user={target({
          temporaryPasswordExpiresAt: 'não-é-data',
          temporaryPasswordExpiresInSeconds: 3600,
        })}
      />,
      { user: admin() },
    )
    expect(screen.getByText('Senha temporária com validade desconhecida')).toBeInTheDocument()
    expect(screen.queryByText(/válida/)).toBeNull()
    expect(screen.queryByText(/Invalid Date/)).toBeNull()
  })

  it('ouvintes de foco só enquanto há validade futura a vigiar', () => {
    const add = vi.spyOn(window, 'addEventListener')
    // `expiresInSeconds` não-null exige um `expiresAt` não-null (invariante
    // documentada em `user.types.ts`); o valor em si não importa para este
    // teste, só precisa ser uma data válida.
    const expiresAt = new Date(Date.now() + 3600_000).toISOString()
    const focusListeners = (expiresInSeconds: number | null) => {
      add.mockClear()
      const { unmount } = renderWithProviders(
        <UserPasswordActions
          user={target({
            temporaryPasswordExpiresAt: expiresInSeconds === null ? null : expiresAt,
            temporaryPasswordExpiresInSeconds: expiresInSeconds,
          })}
        />,
        { user: admin() },
      )
      const count = add.mock.calls.filter(([type]) => type === 'focus').length
      unmount()
      return count
    }
    try {
      const none = focusListeners(null)
      expect(focusListeners(0)).toBe(none)
      expect(focusListeners(3600)).toBe(none + 1)
    } finally {
      add.mockRestore()
    }
  })

  it('timer que dispara alguns ms antes da validade reagenda e o badge vira "expirada"', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const start = Date.now()
      const expiresAt = new Date(start + 60_000).toISOString()
      renderWithProviders(
        <UserPasswordActions
          user={target({
            temporaryPasswordExpiresAt: expiresAt,
            temporaryPasswordExpiresInSeconds: 60,
          })}
        />,
        {
          user: admin(),
        },
      )
      // Relógio 10 ms atrás dos timers: o callback roda com Date.now() < validade.
      vi.setSystemTime(start - 10)
      act(() => {
        vi.advanceTimersByTime(60_000)
      })
      act(() => {
        vi.advanceTimersByTime(10)
      })
      expect(screen.getByText('Senha temporária expirada')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('exigir nova senha pede confirmação, chama a API e avisa', async () => {
    vi.mocked(requirePasswordChange).mockResolvedValueOnce(undefined)
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })

    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'As sessões abertas dele serão encerradas.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(requirePasswordChange).toHaveBeenCalledWith('target-1'))
    expect(notify.success).toHaveBeenCalledWith('Troca de senha exigida')
  })

  it('confirmar "Exigir" duas vezes no mesmo tick faz uma chamada só', async () => {
    vi.mocked(requirePasswordChange).mockReturnValueOnce(new Promise(() => {}))
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    const confirm = screen.getByRole('button', { name: 'Confirmar' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(requirePasswordChange).toHaveBeenCalledTimes(1))
  })

  it('exigir com sucesso marca mustChangePassword no cache na hora', async () => {
    vi.mocked(requirePasswordChange).mockResolvedValueOnce(undefined)
    const targetUser = target()
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(queryKeys.users.detail(targetUser.id), targetUser)
    renderWithProviders(<UserPasswordActions user={targetUser} />, { user: admin(), queryClient })
    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.users.detail(targetUser.id))).toMatchObject({
        mustChangePassword: true,
      }),
    )
  })

  it('senha temporária aparece uma vez, copia e some ao fechar — sem ir ao cache', async () => {
    const targetUser = target()
    const detailKey = queryKeys.users.detail(targetUser.id)
    const queryClient = createTestQueryClient()
    // Semeia o cache como a página de detalhe do usuário já teria feito
    // (via `getUser`), para que o guard `if (previous)` do componente
    // encontre uma entrada e REALMENTE escreva no cache — sem isto, o
    // teste passaria mesmo se o componente nunca chamasse `setQueryData`.
    queryClient.setQueryData(detailKey, targetUser)

    const setQueryData = vi.spyOn(QueryClient.prototype, 'setQueryData')
    vi.mocked(issueTemporaryPassword).mockResolvedValueOnce({
      temporaryPassword: TEMP,
      expiresAt: new Date(Date.now() + 7200_000).toISOString(),
      expiresInSeconds: 7200,
    })
    renderWithProviders(<UserPasswordActions user={targetUser} />, { user: admin(), queryClient })

    fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('A senha atual deixa de funcionar agora')
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))

    expect(await screen.findByText(TEMP)).toBeInTheDocument()
    expect(screen.getByText('Esta senha não será mostrada de novo.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(TEMP)

    // O componente REALMENTE escreveu no cache — só a validade, nunca a senha.
    const detailWrites = setQueryData.mock.calls.filter((call) => {
      try {
        return JSON.stringify(call[0]) === JSON.stringify(detailKey)
      } catch {
        return false
      }
    })
    expect(detailWrites.length).toBeGreaterThan(0)
    expect(detailWrites[0][1]).toMatchObject({
      mustChangePassword: true,
      temporaryPasswordExpiresAt: expect.any(String),
      temporaryPasswordExpiresInSeconds: expect.any(Number),
    })
    for (const call of setQueryData.mock.calls) {
      expect(JSON.stringify(call[1])).not.toContain(TEMP)
    }

    // O backdrop do resultado NÃO fecha.
    fireEvent.click(screen.getByTestId('dialog-backdrop'))
    expect(screen.getByText(TEMP)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByText(TEMP)).toBeNull()

    // Nem o cache de mutations do React Query pode reter a senha depois de
    // fechado — TanStack v5 mantém `mutation.state.data` na mutation cache
    // enquanto montado e por `gcTime` (1 s) depois disso. A coleta roda num
    // `setTimeout`, daí o `waitFor` com folga acima do `gcTime`.
    await waitFor(
      () => {
        const mutationStates = queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.state)
        expect(JSON.stringify(mutationStates)).not.toContain(TEMP)
      },
      { timeout: 3000 },
    )

    setQueryData.mockRestore()
  })

  it.each([
    ['Exigir nova senha no próximo login', 'Confirmar', requirePasswordChange],
    ['Gerar senha temporária (2 h)', 'Gerar', issueTemporaryPassword],
  ])(
    'com a requisição em voo (%s) Cancelar, Esc e backdrop não fecham',
    async (open, confirm, api) => {
      vi.mocked(api as () => Promise<unknown>).mockReturnValueOnce(new Promise(() => {}))
      renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
      fireEvent.click(screen.getByRole('button', { name: open }))
      fireEvent.click(screen.getByRole('button', { name: confirm }))

      await waitFor(() => expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled())
      fireEvent.keyDown(window, { key: 'Escape' })
      fireEvent.click(screen.getByTestId('dialog-backdrop'))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    },
  )

  describe('"Gerar" em voo e saída da página', () => {
    const deferred = () => {
      let resolve: (value: {
        temporaryPassword: string
        expiresAt: string
        expiresInSeconds: number
      }) => void = () => {}
      const promise = new Promise<{
        temporaryPassword: string
        expiresAt: string
        expiresInSeconds: number
      }>((r) => {
        resolve = r
      })
      return { promise, resolve }
    }
    const beforeUnloadCancelled = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    it('pede confirmação ao fechar/recarregar a aba com a geração em voo e com a senha na tela', async () => {
      const call = deferred()
      vi.mocked(issueTemporaryPassword).mockReturnValueOnce(call.promise)
      renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
      expect(beforeUnloadCancelled()).toBe(false)

      fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
      fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
      await waitFor(() => expect(beforeUnloadCancelled()).toBe(true))

      await act(async () => {
        call.resolve({
          temporaryPassword: TEMP,
          expiresAt: new Date(Date.now() + 7200_000).toISOString(),
          expiresInSeconds: 7200,
        })
      })
      await screen.findByText(TEMP)
      // O modal com a senha única aberto também segura a saída.
      expect(beforeUnloadCancelled()).toBe(true)
      fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
      expect(beforeUnloadCancelled()).toBe(false)
    })

    it('desmontar com a geração em voo e falha de rede: avisa que a senha pode ter sido gerada', async () => {
      let reject: (error: unknown) => void = () => {}
      vi.mocked(issueTemporaryPassword).mockReturnValueOnce(
        new Promise((_, r) => {
          reject = r
        }),
      )
      const { unmount } = renderWithProviders(<UserPasswordActions user={target()} />, {
        user: admin(),
      })
      fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
      fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar' })).toBeDisabled())
      unmount()
      await act(async () => {
        reject(new ApiError({ message: 'rede' }))
      })
      await waitFor(() =>
        expect(notify.warning).toHaveBeenCalledWith(
          'Senha temporária incerta',
          expect.stringMatching(/pode ter sido gerada/),
        ),
      )
    })

    it('desmontar com a geração em voo avisa que a senha gerada se perdeu', async () => {
      const call = deferred()
      vi.mocked(issueTemporaryPassword).mockReturnValueOnce(call.promise)
      const { unmount } = renderWithProviders(<UserPasswordActions user={target()} />, {
        user: admin(),
      })
      fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
      fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar' })).toBeDisabled())

      unmount()
      expect(beforeUnloadCancelled()).toBe(false)
      await act(async () => {
        call.resolve({
          temporaryPassword: TEMP,
          expiresAt: new Date(Date.now() + 7200_000).toISOString(),
          expiresInSeconds: 7200,
        })
      })
      await waitFor(() =>
        expect(notify.warning).toHaveBeenCalledWith(
          'Senha temporária não exibida',
          expect.stringMatching(/Gere outra/),
        ),
      )
      expect(JSON.stringify(vi.mocked(notify.warning).mock.calls)).not.toContain(TEMP)
    })
  })

  const gerarSenha = async () => {
    vi.mocked(issueTemporaryPassword).mockResolvedValueOnce({
      temporaryPassword: TEMP,
      expiresAt: new Date(Date.now() + 7200_000).toISOString(),
      expiresInSeconds: 7200,
    })
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
    fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
    await screen.findByText(TEMP)
  }

  it('copiar com sucesso avisa com toast', async () => {
    await gerarSenha()
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Senha copiada', expect.any(String)),
    )
  })

  it('copiar que falha avisa com toast de erro e mantém o modal aberto', async () => {
    await gerarSenha()
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(() => Promise.reject(new Error('negado'))) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao copiar',
        'Não foi possível copiar a senha. Copie manualmente antes de fechar.',
      ),
    )
    expect(screen.getByText(TEMP)).toBeInTheDocument()
  })

  it('403 com código comum (SUPERADMIN_REQUIRED) mostra a mensagem específica', async () => {
    vi.mocked(issueTemporaryPassword).mockRejectedValueOnce(apiError(403, 'SUPERADMIN_REQUIRED'))
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
    fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Senha e acesso',
        'Esta ação exige um superadmin Pagana.',
      ),
    )
  })

  it('conta inativa: temporária desabilitada com a dica; exigir continua disponível', () => {
    renderWithProviders(<UserPasswordActions user={target({ active: false })} />, { user: admin() })
    const temp = screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' })
    expect(temp).toBeDisabled()
    expect(temp).toHaveAttribute('title', 'Ative a conta primeiro')
    expect(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' })).toBeEnabled()
  })

  it.each([
    [
      'Gerar senha temporária (2 h)',
      'Gerar',
      issueTemporaryPassword,
      apiError(409, 'USER_INACTIVE'),
    ],
    ['Gerar senha temporária (2 h)', 'Gerar', issueTemporaryPassword, apiError(404)],
    ['Exigir nova senha no próximo login', 'Confirmar', requirePasswordChange, apiError(404)],
  ])(
    'recusa que revela estado desatualizado (%s → %#) revalida o usuário',
    async (open, confirm, api, err) => {
      vi.mocked(api as () => Promise<unknown>).mockRejectedValueOnce(err)
      const queryClient = createTestQueryClient()
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
      renderWithProviders(<UserPasswordActions user={target()} />, { user: admin(), queryClient })
      fireEvent.click(screen.getByRole('button', { name: open }))
      fireEvent.click(screen.getByRole('button', { name: confirm }))
      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.users.detail('target-1') })
    },
  )

  it.each([
    ['rede/timeout', new ApiError({ message: 'Tempo limite', status: undefined })],
    ['5xx', apiError(503)],
  ])(
    '"Gerar" com resultado desconhecido (%s) revalida usuário e trilha e avisa que a senha anterior pode ter caído',
    async (_label, err) => {
      vi.mocked(issueTemporaryPassword).mockRejectedValueOnce(err)
      const queryClient = createTestQueryClient()
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
      renderWithProviders(<UserPasswordActions user={target()} />, { user: admin(), queryClient })
      fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
      fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.users.detail('target-1') })
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.audit.forEntity('User', 'target-1'),
      })
      expect(vi.mocked(notify.error).mock.calls[0][1]).toContain(
        'A senha anterior pode já ter sido invalidada',
      )
    },
  )

  it('"Exigir" com 5xx revalida o usuário, sem o aviso de senha invalidada', async () => {
    vi.mocked(requirePasswordChange).mockRejectedValueOnce(apiError(500))
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin(), queryClient })
    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.users.detail('target-1') })
    expect(vi.mocked(notify.error).mock.calls[0][1]).not.toContain('senha anterior')
  })

  it('"Gerar" que fica desabilitado com o foco nele leva o foco ao título do bloco', () => {
    let setUser: (user: User) => void = () => {}
    function Harness() {
      const [user, set] = useState(() => target())
      setUser = set
      return <UserPasswordActions user={user} />
    }
    renderWithProviders(<Harness />, { user: admin() })
    const temp = screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' })
    temp.focus()
    // Ex.: refetch depois de um 409 USER_INACTIVE traz a conta desativada.
    act(() => setUser(target({ active: false })))
    expect(screen.getByRole('heading', { name: 'Senha e acesso' })).toHaveFocus()
  })

  it('422 CANNOT_RESET_OWN_PASSWORD ao exigir troca, com o toast global de mutation ligado: um toast só, com o texto do catálogo', async () => {
    vi.mocked(requirePasswordChange).mockRejectedValueOnce(
      apiError(422, 'CANNOT_RESET_OWN_PASSWORD'),
    )
    // O `MutationCache` de produção (o default global de erro de mutation).
    const queryClient = new QueryClient({
      mutationCache: new MutationCache({
        onError: productionQueryClient.getMutationCache().config.onError,
      }),
      defaultOptions: { queries: { retry: false } },
    })
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin(), queryClient })
    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    await act(async () => {})
    expect(notify.error).toHaveBeenCalledTimes(1)
    expect(notify.error).toHaveBeenCalledWith(
      'Senha e acesso',
      API_CODE_MESSAGES.CANNOT_RESET_OWN_PASSWORD,
    )
  })

  it('409 TEMPORARY_PASSWORD_PENDING ao exigir troca: mensagem neutra (cobre conta ativa e inativa)', async () => {
    vi.mocked(requirePasswordChange).mockRejectedValueOnce(
      apiError(409, 'TEMPORARY_PASSWORD_PENDING'),
    )
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Senha e acesso',
        'Esta conta tem uma senha temporária pendente: gere uma nova senha temporária; se a conta estiver inativa, ative-a primeiro.',
      ),
    )
  })

  it('com senha temporária (vigente ou vencida), "Exigir nova senha" fica desabilitado com a dica', () => {
    renderWithProviders(
      <UserPasswordActions
        user={target({ temporaryPasswordExpiresAt: '2020-01-01T00:00:00.000Z' })}
      />,
      { user: admin() },
    )
    const reset = screen.getByRole('button', { name: 'Exigir nova senha no próximo login' })
    expect(reset).toBeDisabled()
    expect(reset).toHaveAttribute(
      'title',
      'Esta conta tem uma senha temporária pendente: para trocá-la, gere uma nova senha temporária.',
    )
    expect(screen.getByRole('button', { name: /Gerar senha temporária/ })).toBeEnabled()
  })

  it('"Exigir" que fica desabilitado com o foco nele leva o foco ao título do bloco', () => {
    let setUser: (user: User) => void = () => {}
    function Harness() {
      const [user, set] = useState(() => target())
      setUser = set
      return <UserPasswordActions user={user} />
    }
    renderWithProviders(<Harness />, { user: admin() })
    screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }).focus()
    act(() => setUser(target({ temporaryPasswordExpiresAt: '2020-01-01T00:00:00.000Z' })))
    expect(screen.getByRole('heading', { name: 'Senha e acesso' })).toHaveFocus()
  })

  it('temporária pendente em conta inativa: dica visível com o caminho (ativar e gerar outra)', () => {
    renderWithProviders(
      <UserPasswordActions
        user={target({ active: false, temporaryPasswordExpiresAt: '2020-01-01T00:00:00.000Z' })}
      />,
      { user: admin() },
    )
    expect(screen.getByText(/ative a conta e gere uma nova senha temporária/)).toBeInTheDocument()
  })

  it('troca já exigida: "Exigir nova senha" desabilitado com a dica', () => {
    renderWithProviders(<UserPasswordActions user={target({ mustChangePassword: true })} />, {
      user: admin(),
    })
    const reset = screen.getByRole('button', { name: 'Exigir nova senha no próximo login' })
    expect(reset).toBeDisabled()
    expect(reset).toHaveAttribute('title', 'A troca já está exigida')
  })

  it('409 TEMPORARY_PASSWORD_PENDING com a conta inativa em cache: a mesma mensagem neutra', async () => {
    // "Gerar" fica desabilitado com a conta inativa: dispara pelo "Exigir" de
    // uma conta inativa cuja temporária a tela ainda não conhecia.
    vi.mocked(requirePasswordChange).mockRejectedValueOnce(
      apiError(409, 'TEMPORARY_PASSWORD_PENDING'),
    )
    renderWithProviders(<UserPasswordActions user={target({ active: false })} />, {
      user: admin(),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Senha e acesso',
        'Esta conta tem uma senha temporária pendente: gere uma nova senha temporária; se a conta estiver inativa, ative-a primeiro.',
      ),
    )
  })

  it('falha ao carregar a trilha mostra o aviso', async () => {
    vi.mocked(listAudit).mockRejectedValueOnce(apiError(500))
    renderWithProviders(<UserPasswordActions user={target()} />, {
      user: admin(['canManageUsers', 'canViewAudit']),
    })
    expect(
      await screen.findByText('Não foi possível carregar o histórico de senha.'),
    ).toBeInTheDocument()
  })

  it('rótulos das ações de redefinição por e-mail (PP-40)', async () => {
    vi.mocked(listAudit).mockResolvedValueOnce({
      items: [
        {
          id: 'r1',
          entity: 'User',
          entityId: 'target-1',
          action: 'user.password_reset_completed',
          actorUserId: 'target-1',
          payload: {},
          occurredAt: '2026-09-24T12:00:00.000Z',
        },
      ],
      total: 1,
      limit: 5,
      offset: 0,
    })
    renderWithProviders(<UserPasswordActions user={target()} />, {
      user: admin(['canManageUsers', 'canViewAudit']),
    })
    expect(await screen.findByText('Senha redefinida por e-mail')).toBeInTheDocument()
  })

  it('recusa 403 não revalida o usuário', async () => {
    vi.mocked(issueTemporaryPassword).mockRejectedValueOnce(apiError(403))
    const queryClient = createTestQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin(), queryClient })
    fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('conta Pagana vista por admin não Pagana: as duas ações desabilitadas com a dica', () => {
    renderWithProviders(<UserPasswordActions user={target({ pagana: true })} />, {
      user: paganaUser({ id: 'admin-1', pagana: false, permissions: ['canManageUsers'] }),
    })
    for (const name of ['Exigir nova senha no próximo login', 'Gerar senha temporária (2 h)']) {
      const button = screen.getByRole('button', { name })
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute(
        'title',
        'Só um operador Pagana administra a senha desta conta',
      )
    }
  })

  it('conta Pagana vista por admin Pagana: ações disponíveis', () => {
    renderWithProviders(<UserPasswordActions user={target({ pagana: true })} />, { user: admin() })
    expect(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' })).toBeEnabled()
  })

  it.each([
    [apiError(403), 'Seu usuário não tem permissão para gerenciar este usuário.'],
    [apiError(409, 'USER_INACTIVE'), 'Ative a conta antes de gerar uma senha temporária.'],
    [
      apiError(422, 'CANNOT_RESET_OWN_PASSWORD'),
      'Para trocar a sua própria senha, use a troca de senha da sua conta.',
    ],
  ])('traduz a recusa %#', async (err, message) => {
    vi.mocked(issueTemporaryPassword).mockRejectedValueOnce(err)
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
    fireEvent.click(screen.getByRole('button', { name: 'Gerar senha temporária (2 h)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Gerar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Senha e acesso', message))
  })

  describe('trilha de senha', () => {
    const entry = (i: number, action: string): AuditEntry => ({
      id: `e${i}`,
      entity: 'User',
      entityId: 'target-1',
      action,
      actorUserId: null,
      payload: {},
      occurredAt: '2026-09-24T12:00:00.000Z',
    })
    // Sem `total`, a página é a última da lista.
    const page = (items: AuditEntry[], offset: number, total = offset + items.length) => ({
      items,
      total,
      limit: 200,
      offset,
    })
    const viewer = () => admin(['canManageUsers', 'canViewAudit'])

    it('uma chamada só, filtrando no servidor pelas ações de senha e limit 5', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([entry(1, 'user.password_change_required')], 0))
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      expect(await screen.findByText('Troca de senha exigida')).toBeInTheDocument()
      expect(listAudit).toHaveBeenCalledTimes(1)
      expect(listAudit).toHaveBeenCalledWith({
        entity: 'User',
        entityId: 'target-1',
        actions: [
          'user.password_change_required',
          'user.temporary_password_issued',
          'user.password_changed',
          'user.password_reset_requested',
          'user.password_reset_completed',
          'user.password_set_by_admin',
        ],
        limit: 5,
      })
    })

    it('guarda a trilha filtrada numa chave própria, sob o prefixo da entidade', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([entry(1, 'user.password_change_required')], 0))
      const queryClient = createTestQueryClient()
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer(), queryClient })
      await screen.findByText('Troca de senha exigida')
      expect(
        queryClient.getQueryData([
          ...queryKeys.audit.forEntity('User', 'target-1'),
          'password-trail',
        ]),
      ).toEqual([expect.objectContaining({ id: 'e1' })])
      // A chave genérica da entidade fica livre para a lista completa.
      expect(
        queryClient.getQueryData(queryKeys.audit.forEntity('User', 'target-1')),
      ).toBeUndefined()
    })

    it('a invalidação pelo prefixo da entidade recarrega a trilha após exigir nova senha', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([], 0))
      vi.mocked(requirePasswordChange).mockResolvedValueOnce(undefined)
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      await waitFor(() => expect(listAudit).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: 'Exigir nova senha no próximo login' }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
      await waitFor(() => expect(listAudit).toHaveBeenCalledTimes(2))
    })

    it('ação sem rótulo (inclusive \'constructor\') aparece como "Ação de senha", sem filtro no cliente', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([entry(1, 'constructor')], 0))
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      expect(await screen.findByText('Ação de senha')).toBeInTheDocument()
    })

    it('pedido de redefinição sem ator: "Pedido pela tela de recuperação"', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([entry(1, 'user.password_reset_requested')], 0))
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      expect(await screen.findByText(/· Pedido pela tela de recuperação/)).toBeInTheDocument()
    })

    it('redefinição concluída sem ator: "Pelo link de redefinição"', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([entry(1, 'user.password_reset_completed')], 0))
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      expect(await screen.findByText(/· Pelo link de redefinição/)).toBeInTheDocument()
    })

    it('senha definida pela CLI de emergência: autor "Recuperação de emergência"', async () => {
      vi.mocked(listAudit).mockResolvedValue(
        page(
          [
            {
              ...entry(1, 'user.password_set_by_admin'),
              actorUserId: null,
              payload: { author: 'break_glass' },
            },
          ],
          0,
        ),
      )
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      expect(await screen.findByText(/· Recuperação de emergência/)).toBeInTheDocument()
    })

    it('senha definida por administrador tem rótulo próprio', async () => {
      vi.mocked(listAudit).mockResolvedValue(page([entry(1, 'user.password_set_by_admin')], 0))
      renderWithProviders(<UserPasswordActions user={target()} />, { user: viewer() })
      expect(await screen.findByText('Senha definida por administrador')).toBeInTheDocument()
    })
  })

  describe('nomes dos autores', () => {
    const row = (
      id: string,
      actorUserId: string | null,
      action = 'user.temporary_password_issued',
    ): AuditEntry => ({
      id,
      entity: 'User',
      entityId: 'target-1',
      action,
      actorUserId,
      payload: {},
      occurredAt: '2026-09-24T12:00:00.000Z',
    })

    it('3 entradas do mesmo autor fazem uma única requisição GET /users/{id}', async () => {
      vi.mocked(getUser).mockClear()
      vi.mocked(listAudit).mockResolvedValue({
        items: [row('a1', 'admin-2'), row('a2', 'admin-2'), row('a3', 'admin-2')],
        total: 3,
        limit: 50,
        offset: 0,
      })
      renderWithProviders(<UserPasswordActions user={target()} />, {
        user: admin(['canManageUsers', 'canViewAudit']),
      })
      expect(await screen.findAllByText(/Ana Admin/)).toHaveLength(3)
      expect(getUser).toHaveBeenCalledTimes(1)
      expect(getUser).toHaveBeenCalledWith('admin-2')
    })

    const trailWith = (...items: AuditEntry[]) =>
      vi.mocked(listAudit).mockResolvedValue({ items, total: items.length, limit: 200, offset: 0 })
    const renderViewer = () =>
      renderWithProviders(<UserPasswordActions user={target()} />, {
        user: admin(['canManageUsers', 'canViewAudit']),
      })

    it('autor com nome vazio aparece pelo login, não como marcador de carregando', async () => {
      vi.mocked(getUser).mockResolvedValueOnce({
        id: 'admin-3',
        name: '',
        login: 'beto@gav.com.br',
      } as User)
      trailWith(row('a1', 'admin-3'))
      renderViewer()
      expect(await screen.findByText(/beto@gav\.com\.br/)).toBeInTheDocument()
    })

    it('actorUserId null (sistema) aparece como "Sistema", sem requisição', async () => {
      vi.mocked(getUser).mockClear()
      trailWith(row('a1', null))
      renderViewer()
      expect(await screen.findByText(/· Sistema/)).toBeInTheDocument()
      expect(screen.queryByText(/Administrador/)).toBeNull()
      expect(getUser).not.toHaveBeenCalled()
    })

    it('autor ainda carregando mostra um marcador neutro, não "Administrador"', async () => {
      vi.mocked(getUser).mockReturnValueOnce(new Promise(() => {}))
      trailWith(row('a1', 'admin-2'))
      renderViewer()
      expect(await screen.findByText(/· …/)).toBeInTheDocument()
      expect(screen.queryByText(/Administrador/)).toBeNull()
    })

    it.each([404, 403])(
      'autor fora do escopo (%i) aparece como "Outro administrador"',
      async (status) => {
        vi.mocked(getUser).mockRejectedValueOnce(apiError(status))
        trailWith(row('a1', 'admin-2'))
        renderViewer()
        expect(await screen.findByText(/· Outro administrador/)).toBeInTheDocument()
      },
    )

    it('autor que falha por outro motivo (500) aparece como "Usuário desconhecido"', async () => {
      vi.mocked(getUser).mockRejectedValueOnce(apiError(500))
      trailWith(row('a1', 'admin-2'))
      renderViewer()
      expect(await screen.findByText(/· Usuário desconhecido/)).toBeInTheDocument()
    })

    it('quando o autor é o próprio usuário-alvo, não faz requisição e usa o nome da prop', async () => {
      vi.mocked(getUser).mockClear()
      vi.mocked(listAudit).mockResolvedValue({
        items: [row('a1', 'target-1', 'user.password_changed')],
        total: 1,
        limit: 50,
        offset: 0,
      })
      renderWithProviders(<UserPasswordActions user={target()} />, {
        user: admin(['canManageUsers', 'canViewAudit']),
      })
      expect(await screen.findByText('Senha alterada pelo usuário')).toBeInTheDocument()
      expect(screen.getByText(/Operador/)).toBeInTheDocument()
      expect(getUser).not.toHaveBeenCalled()
    })
  })

  it('com canViewAudit mostra a trilha com o autor; sem ela, não consulta', async () => {
    vi.mocked(listAudit).mockResolvedValueOnce({
      items: [
        {
          id: 'a1',
          entity: 'User',
          entityId: 'target-1',
          action: 'user.temporary_password_issued',
          actorUserId: 'admin-1',
          payload: {},
          occurredAt: '2026-09-24T12:00:00.000Z',
        },
        {
          id: 'a2',
          entity: 'User',
          entityId: 'target-1',
          action: 'user.updated',
          actorUserId: 'admin-1',
          payload: {},
          occurredAt: '2026-09-24T11:00:00.000Z',
        },
      ],
      total: 2,
      limit: 20,
      offset: 0,
    })
    const { unmount } = renderWithProviders(<UserPasswordActions user={target()} />, {
      user: admin(['canManageUsers', 'canViewAudit']),
    })
    expect(await screen.findByText('Senha temporária gerada')).toBeInTheDocument()
    // O filtro é do servidor: o que vier aparece (sem rótulo, como "Ação de senha").
    expect((await screen.findAllByText(/Ana Admin/)).length).toBeGreaterThan(0)
    expect(screen.queryByText('user.updated')).toBeNull()
    unmount()

    vi.mocked(listAudit).mockClear()
    renderWithProviders(<UserPasswordActions user={target()} />, { user: admin() })
    expect(listAudit).not.toHaveBeenCalled()
  })
})
