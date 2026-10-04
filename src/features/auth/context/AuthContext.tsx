import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  changePasswordApi,
  changePasswordWithRestrictedTokenApi,
  getMeApi,
  loginApi,
} from '../api/auth-api'
import {
  AUTH_NO_ACTIVE_MEMBERSHIP_EVENT,
  AUTH_SESSION_ENDED_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
  isRefreshRefusal,
  isSessionUnauthorizedError,
  refreshAccessToken,
  withCredentialChange,
} from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import {
  clearTokens,
  getTokens,
  getUserFromToken,
  readFreshTokens,
  saveTokens,
  validateAuthTokens,
} from '../storage/token-storage'
import { bumpSessionEpoch, currentSessionEpoch, tokenSubject } from '../storage/session-epoch'
import {
  isPasswordChangeRequired,
  type AuthTokens,
  type ChangePasswordInput,
  type LoginCredentials,
  type PasswordChangeReason,
  type User,
} from '../types/auth.types'
import { AuthContext } from './auth-context'
import { queryClient } from '../../../lib/query/query-client'
import {
  PASSWORD_MESSAGES,
  PasswordAlreadyChangedError,
  PasswordChangedElsewhereError,
  SessionEndedError,
} from '../password-rules'

/** Espera antes da segunda (e última) tentativa automática da restauração. */
const RESTORE_RETRY_DELAY_MS = 1500

/**
 * A troca obrigatória pendente. Vive SÓ neste `useState`: nunca storage, nunca
 * React Query. Recarregar a página a apaga e o usuário volta ao login — é o
 * comportamento pedido (PP-45), não uma limitação.
 */
interface PendingPasswordChange {
  passwordChangeToken: string
  reason: PasswordChangeReason
  currentPassword: string
}

/**
 * Sobrepõe ao usuário lido do JWT o que só `/auth/me` sabe: nome, papel,
 * estabelecimento, permissões efetivas e o bloco de capabilities. Campos que a
 * resposta não trouxer mantêm o valor anterior.
 */
function mergeProfile(prev: User, profile: User): User {
  return {
    ...prev,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    login: profile.login,
    pagana: profile.pagana,
    establishment: profile.establishment ?? prev.establishment,
    establishmentId: profile.establishment?.id ?? profile.establishmentId ?? prev.establishmentId,
    permissions: profile.permissions ?? prev.permissions,
    capabilities: profile.capabilities ?? prev.capabilities,
    memberships: profile.memberships ?? prev.memberships,
    cities: profile.cities ?? prev.cities,
  }
}

/**
 * O mesmo veredito que a API dá em toda rota fora de `/auth/*`: conta central
 * (sem estabelecimento), sem `pagana: true` e com a lista de vínculos VAZIA.
 * Decidir aqui, na resposta do `/auth/me`, poupa o testador de ver as listas
 * quebrarem antes de a tela explicativa aparecer. `memberships` ausente não
 * decide nada — o 403 continua sendo a palavra final.
 */
function profileHasNoActiveMembership(profile: User): boolean {
  return (
    Array.isArray(profile.memberships) &&
    profile.memberships.length === 0 &&
    !profile.pagana &&
    !profile.establishment &&
    !profile.establishmentId
  )
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isInitializing, setIsInitializing] = useState(true)
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [noActiveMembership, setNoActiveMembership] = useState(false)
  const [pending, setPending] = useState<PendingPasswordChange | null>(null)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  // A restauração falhou por motivo transitório: o login oferece "Tentar de novo".
  const [restoreFailed, setRestoreFailed] = useState(false)
  // Espelhos síncronos de `user` e `pending`, gravados SÓ pelos setters
  // abaixo junto com o estado: o listener de fim de sessão precisa saber, no
  // instante do evento (antes do próximo render), se há sessão na tela.
  const userRef = useRef<User | null>(null)
  const pendingRef = useRef<PendingPasswordChange | null>(null)
  const setUserState = useCallback((next: User | null) => {
    userRef.current = next
    setUser(next)
  }, [])
  const setPendingState = useCallback((next: PendingPasswordChange | null) => {
    pendingRef.current = next
    setPending(next)
  }, [])
  const hasSession = useCallback(() => userRef.current !== null || pendingRef.current !== null, [])

  /**
   * O ÚNICO teardown de sessão do provider: logout, sessão expirada (inclui a
   * conta marcada pelo administrador, que a API encerra revogando o refresh) e
   * troca obrigatória que não subiu passam todos por aqui, para nenhum deles
   * esquecer um pedaço (tokens, cache, pendente). O aviso do login fica com
   * quem chama: logout voluntário não deixa aviso.
   */
  const endSession = useCallback(
    (options?: { keepStorage?: boolean }) => {
      bumpSessionEpoch()
      // `keepStorage`: o par guardado é de OUTRA sessão viva (outra conta em
      // outra aba) — esta aba sai sem apagá-lo.
      if (!options?.keepStorage) clearTokens()
      queryClient.clear()
      setUserState(null)
      setNoActiveMembership(false)
      setPendingState(null)
    },
    [setUserState, setPendingState],
  )

  // Busca o perfil completo via /auth/me (sem precisar de canManageUsers) e
  // funde com o que já veio do token. Falha de perfil não derruba a sessão.
  const loadProfile = useCallback(async (isActive: () => boolean) => {
    try {
      const profileData = await getMeApi()
      if (isActive() && profileData) {
        setUser((prev) => (prev ? mergeProfile(prev, profileData) : prev))
        if (profileHasNoActiveMembership(profileData)) setNoActiveMembership(true)
      }
    } catch {
      // Mantém dados obtidos do token se a chamada de perfil falhar
    }
  }, [])

  const restoreSession = useCallback(
    async (isActive: () => boolean) => {
      const storedTokens = getTokens()
      if (!storedTokens) {
        if (isActive()) setIsInitializing(false)
        return
      }

      const storedUser = validateAuthTokens(storedTokens)
      if (storedUser) {
        if (isActive()) setUserState(storedUser)
        // O layout só é decidido depois do /auth/me (ex.: conta sem vínculo),
        // para a tela não montar uma árvore e trocar por outra logo depois.
        await loadProfile(isActive)
        if (isActive()) setIsInitializing(false)
        return
      }

      // Refresh sob o lock compartilhado do api-client; recusado, ele limpa
      // os tokens e anuncia o fim (que este provider ignora aqui: ainda não
      // há sessão na tela). Falha transitória ganha UMA nova tentativa curta.
      const refresh = async () => {
        try {
          await refreshAccessToken()
        } catch (error) {
          if (!(error instanceof ApiError) || isRefreshRefusal(error)) throw error
          await new Promise((resolve) => setTimeout(resolve, RESTORE_RETRY_DELAY_MS))
          if (!isActive()) throw error
          await refreshAccessToken()
        }
      }

      try {
        await refresh()
        const refreshedTokens = getTokens()
        const refreshedUser = refreshedTokens ? getUserFromToken(refreshedTokens.accessToken) : null
        if (!refreshedUser) throw new Error('Resposta de autenticação inválida')
        if (isActive()) setUserState(refreshedUser)
        await loadProfile(isActive)
      } catch (error) {
        if (!isActive()) return
        const current = getTokens()
        if (current && current.refreshToken !== storedTokens.refreshToken) {
          // Outro caminho (outra aba) gravou um par novo enquanto a
          // restauração renovava: a falha é do par antigo, a sessão segue com
          // o novo — nunca apagar os tokens dela.
          const currentUser = getUserFromToken(current.accessToken)
          if (currentUser) {
            setUserState(currentUser)
            await loadProfile(isActive)
          }
          return
        }
        if (!(error instanceof ApiError) || isRefreshRefusal(error)) {
          // Recusa do refresh (qualquer 4xx exceto 408/429 — a regra de
          // `isRefreshRefusal`, a mesma do executeRefresh) ou resposta
          // inválida: a sessão acabou, e o login diz isso.
          endSession()
          if (error instanceof ApiError) setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
          return
        }
        // 408, 429, 5xx ou rede, também na segunda tentativa: os tokens ficam,
        // mas o usuário não entra sem uma sessão confirmada. O login explica e
        // oferece "Tentar de novo" (`retrySessionRestore`).
        setSessionNotice(PASSWORD_MESSAGES.sessionUnconfirmed)
        setRestoreFailed(true)
      } finally {
        if (isActive()) setIsInitializing(false)
      }
    },
    [loadProfile, endSession, setUserState],
  )

  useEffect(() => {
    let active = true
    // Sincroniza com um sistema externo (storage + API); o único setState
    // síncrono é o "sem tokens guardados", que encerra a inicialização.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void restoreSession(() => active)
    return () => {
      active = false
    }
  }, [restoreSession])

  const retrySessionRestore = useCallback(() => {
    setRestoreFailed(false)
    setSessionNotice(null)
    setIsInitializing(true)
    void restoreSession(() => true)
  }, [restoreSession])

  useEffect(() => {
    // Sessão encerrada pela API (refresh recusado) ou storage limpo por outra
    // aba: o login diz por quê. Sem sessão na tela (logout nesta aba com
    // requisição em voo, ou restauração em andamento) não há o que encerrar
    // nem aviso a dar — "sessão expirou" seria falso para quem clicou Sair.
    const expireSession = () => {
      if (!hasSession()) return
      endSession()
      setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
    }
    // Tokens sumidos sem recusa da API (logout nesta aba com requisição em
    // voo, ou em outra aba): fim silencioso, sem "sua sessão expirou".
    const endQuietly = () => {
      if (!hasSession()) return
      endSession()
    }
    // Logout em outra aba apaga o par do localStorage compartilhado: esta
    // aba acompanha na hora, sem esperar a próxima requisição.
    // Outra conta entrou em outra aba: o par guardado passou a ser de outro
    // `sub`. Esta aba sai sem apagar o par (é a sessão viva da outra aba).
    const followOtherTab = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || pendingRef.current) return
      const stored = getTokens()
      if (stored === null) {
        endQuietly()
        return
      }
      const onScreen = userRef.current?.id
      const owner = tokenSubject(stored.accessToken)
      if (onScreen && owner && owner !== onScreen) {
        endSession({ keepStorage: true })
        setSessionNotice(PASSWORD_MESSAGES.otherAccountSignedIn)
      }
    }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
    window.addEventListener(AUTH_SESSION_ENDED_EVENT, endQuietly)
    window.addEventListener('storage', followOtherTab)
    return () => {
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
      window.removeEventListener(AUTH_SESSION_ENDED_EVENT, endQuietly)
      window.removeEventListener('storage', followOtherTab)
    }
  }, [endSession, hasSession])

  useEffect(() => {
    const blockSession = () => {
      // As consultas que já falharam com 403 não voltam sozinhas; limpar o
      // cache garante que, vinculada a conta e relogada, nada velho reapareça.
      queryClient.clear()
      setNoActiveMembership(true)
    }
    window.addEventListener(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT, blockSession)
    return () => window.removeEventListener(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT, blockSession)
  }, [])

  // Abre uma sessão do zero: login normal e troca obrigatória concluída —
  // ambos rodam sem usuário logado. (A troca voluntária não passa aqui: ela
  // só grava o par novo e mantém o perfil já carregado.)
  // Grava o par e põe o usuário na tela — síncrono, para caber dentro da
  // trava de credencial. Devolve a época da sessão aberta.
  const saveNewSession = useCallback(
    (tokens: AuthTokens) => {
      // Par recém-emitido: só a forma (o `exp` não é comparado com o
      // relógio local).
      const parsedUser = readFreshTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')
      bumpSessionEpoch()
      saveTokens(tokens)
      setUserState(parsedUser)
      return currentSessionEpoch()
    },
    [setUserState],
  )

  // O perfil só entra se ESTA sessão ainda é a da tela (um logout ou novo
  // login durante o /auth/me não recebe o perfil da sessão anterior).
  const loadProfileFor = useCallback(
    (epoch: number) => loadProfile(() => currentSessionEpoch() === epoch),
    [loadProfile],
  )

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<'session' | 'mustChangePassword'> => {
      setIsLoggingIn(true)
      setLoginError(null)
      setNoActiveMembership(false)
      setPendingState(null)
      setSessionNotice(null)
      setRestoreFailed(false)

      try {
        const response = await loginApi(credentials)
        if (isPasswordChangeRequired(response)) {
          // Começa outra "sessão" (a restrita, só em memória): respostas
          // antigas são descartadas. O storage não é tocado — o par que
          // estiver lá pode ser a sessão viva de outra aba.
          bumpSessionEpoch()
          setPendingState({
            passwordChangeToken: response.passwordChangeToken,
            reason: response.reason,
            currentPassword: credentials.password,
          })
          return 'mustChangePassword'
        }
        await loadProfileFor(saveNewSession(response))
        return 'session'
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Falha na autenticação. Verifique suas credenciais.'
        setLoginError(message)
        throw error
      } finally {
        setIsLoggingIn(false)
      }
    },
    [saveNewSession, loadProfileFor, setPendingState],
  )

  const completePasswordChange = useCallback(
    async (newPassword: string, confirmPassword: string) => {
      if (!pending) throw new Error('Nenhuma troca de senha pendente')
      // Sob a trava de credencial: nenhum refresh corre junto com a troca.
      // O /auth/me fica FORA dela (um 401 ali renovaria e esperaria a trava).
      const epoch = await withCredentialChange(async () => {
        const tokens = await changePasswordWithRestrictedTokenApi(
          { currentPassword: pending.currentPassword, newPassword, confirmPassword },
          pending.passwordChangeToken,
        )
        // A troca foi aceita: a senha guardada em `pending` já não vale.
        // Limpar AGORA garante que nenhuma nova tentativa a reenvie.
        setPendingState(null)
        try {
          return saveNewSession(tokens)
        } catch (error) {
          // O par não foi gravado: o storage (se houver algo) não é desta aba.
          endSession({ keepStorage: true })
          setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
          throw new PasswordAlreadyChangedError({ cause: error })
        }
      })
      await loadProfileFor(epoch)
    },
    [pending, saveNewSession, loadProfileFor, endSession, setPendingState],
  )

  const cancelPasswordChange = useCallback(() => setPendingState(null), [setPendingState])

  const isSameAsCurrent = useCallback(
    (password: string) => pending !== null && password === pending.currentPassword,
    [pending],
  )

  const changeOwnPassword = useCallback(
    async (input: ChangePasswordInput) => {
      // A API revoga os outros refresh tokens da conta (`tokenVersion`); o par
      // devolvido é a sessão que continua valendo aqui.
      const epoch = currentSessionEpoch()
      const subject = tokenSubject(getTokens()?.accessToken)
      // Sob a trava de credencial: o refresh espera a troca e, com o par novo
      // gravado, as requisições concorrentes refazem com ele.
      const attempt = () =>
        withCredentialChange(async () => {
          const tokens = await changePasswordApi(input)
          const stored = getTokens()
          if (stored === null) {
            // "Sair" com a troca em voo: gravar o par agora ressuscitaria a
            // sessão. A senha mudou no servidor, mas não há sessão.
            throw new SessionEndedError()
          }
          if (
            currentSessionEpoch() !== epoch ||
            (subject !== null && tokenSubject(stored.accessToken) !== subject)
          ) {
            // Outra sessão entrou no meio (novo login aqui, outra conta em
            // outra aba): o par não é desta. A senha MUDOU no servidor.
            throw new PasswordChangedElsewhereError()
          }
          if (!readFreshTokens(tokens)) {
            // A troca foi ACEITA, mas o par devolvido não serve: a sessão
            // antiga foi revogada pela própria troca. Mesmo desfecho da troca
            // obrigatória: login com o aviso de que a senha já mudou.
            endSession()
            setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
            throw new PasswordAlreadyChangedError()
          }
          saveTokens(tokens)
        })

      try {
        await attempt()
        return
      } catch (error) {
        if (!isSessionUnauthorizedError(error)) throw error
      }
      // 401 de sessão (access token vencido em /conta ociosa): renova FORA da
      // trava e tenta UMA vez mais. Recusa do refresh já encerrou a sessão
      // (evento de sempre, com o aviso no login).
      try {
        await refreshAccessToken()
      } catch (error) {
        if (isRefreshRefusal(error) || getTokens() === null) {
          throw new SessionEndedError({ cause: error })
        }
        throw error
      }
      try {
        await attempt()
      } catch (error) {
        if (!isSessionUnauthorizedError(error)) throw error
        // Recusado mesmo com o token recém-renovado: a sessão acabou.
        endSession()
        setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
        throw new SessionEndedError({ cause: error })
      }
      // Trocar a senha não muda quem o usuário é: o `user` em tela (perfil do
      // /auth/me) fica como está — o JWT não traz nome nem papel.
    },
    [endSession],
  )

  const logout = useCallback(() => {
    setRestoreFailed(false)
    endSession()
  }, [endSession])

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isInitializing,
        isLoggingIn,
        loginError,
        noActiveMembership,
        login,
        pendingPasswordChange: pending ? { reason: pending.reason } : null,
        completePasswordChange,
        cancelPasswordChange,
        isSameAsCurrent,
        changeOwnPassword,
        sessionNotice,
        restoreFailed,
        retrySessionRestore,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
