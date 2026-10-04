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
} from '../../../lib/api/api-client'
import { getUserFromToken, readFreshTokens, validateAuthTokens } from '../storage/token-storage'
import {
  clearTokens,
  isSameOwner,
  isStillMine,
  readSession,
  saveTokens,
  withAuthLock,
  type SessionSnapshot,
} from '../storage/token-store'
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
 * `memberships` ausente não decide nada — o 403 continua sendo a palavra final.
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
  // Espelhos síncronos de `user` e `pending`: os listeners precisam saber, no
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
   * O ÚNICO teardown de sessão do provider (logout, sessão expirada, troca que
   * não subiu). `keepStorage`: o par guardado é de OUTRA sessão viva (outra
   * conta em outra aba) — esta aba sai sem apagá-lo. O aviso fica com quem chama.
   */
  const endSession = useCallback(
    (options?: { keepStorage?: boolean }) => {
      if (!options?.keepStorage) clearTokens()
      queryClient.clear()
      setUserState(null)
      setNoActiveMembership(false)
      setPendingState(null)
      setRestoreFailed(false)
    },
    [setUserState, setPendingState],
  )

  // Perfil completo via /auth/me, fundido com o que veio do token. Só entra se
  // a sessão `of` (a mesma conta) ainda é a guardada; falha não derruba nada.
  const loadProfile = useCallback(async (of: SessionSnapshot) => {
    try {
      const profile = await getMeApi()
      if (!profile || !isSameOwner(of)) return
      setUser((prev) => (prev ? mergeProfile(prev, profile) : prev))
      if (profileHasNoActiveMembership(profile)) setNoActiveMembership(true)
    } catch {
      // Mantém os dados do token.
    }
  }, [])

  // Põe na tela a sessão guardada agora; o /auth/me não segura a tela — o
  // layout de "sem vínculo" troca quando ele chegar.
  const showStoredSession = useCallback(() => {
    const now = readSession()
    const storedUser = now.tokens ? getUserFromToken(now.tokens.accessToken) : null
    if (!storedUser) return false
    setUserState(storedUser)
    void loadProfile(now)
    return true
  }, [loadProfile, setUserState])

  const restoreSession = useCallback(
    async (isActive: () => boolean) => {
      const stored = readSession()
      if (stored.tokens && !validateAuthTokens(stored.tokens)) {
        // Access token vencido: renova. Falha transitória ganha UMA nova
        // tentativa curta antes de desistir.
        try {
          await refreshAccessToken(stored).catch(async (error: unknown) => {
            if (isRefreshRefusal(error) || !readSession().tokens) throw error
            await new Promise((resolve) => setTimeout(resolve, RESTORE_RETRY_DELAY_MS))
            if (!isActive()) throw error
            return refreshAccessToken(stored)
          })
        } catch (error) {
          if (!isActive()) return
          const now = readSession()
          if (isRefreshRefusal(error)) {
            endSession()
            setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
          } else if (now.tokens && !isStillMine(stored)) {
            // Outra aba gravou um par novo durante a restauração: ele vale.
            showStoredSession()
          } else if (now.tokens) {
            // 5xx, rede, outro 4xx: os tokens ficam, mas não se entra sem
            // sessão confirmada — o login explica e oferece "Tentar de novo".
            setSessionNotice(PASSWORD_MESSAGES.sessionUnconfirmed)
            setRestoreFailed(true)
          }
          // Sem tokens e sem recusa: logout em outra aba — fim silencioso.
          setIsInitializing(false)
          return
        }
      }
      if (!isActive()) return
      if (readSession().tokens && !showStoredSession()) {
        endSession()
        setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
      }
      setIsInitializing(false)
    },
    [endSession, showStoredSession],
  )

  useEffect(() => {
    let active = true
    // Sincroniza com um sistema externo (storage + API).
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
    // Refresh recusado pela API: o login diz por quê. Sem sessão na tela
    // (logout nesta aba com requisição em voo, restauração) não há aviso.
    const expireSession = () => {
      if (!hasSession()) return
      endSession()
      setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
    }
    // Tokens sumidos sem recusa (logout aqui ou em outra aba): fim silencioso.
    const endQuietly = () => {
      if (hasSession()) endSession()
    }
    // Outra aba mexeu no par: logout lá encerra aqui na hora; OUTRA conta
    // entrando encerra esta aba com aviso, sem apagar o par dela.
    const followOtherTab = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || pendingRef.current) return
      const now = readSession()
      if (!now.tokens) return endQuietly()
      const onScreen = userRef.current?.id
      if (onScreen && now.owner && now.owner !== onScreen) {
        endSession({ keepStorage: true })
        setSessionNotice(PASSWORD_MESSAGES.otherAccountSignedIn)
      }
    }
    const blockSession = () => {
      // As consultas que falharam com 403 não voltam sozinhas: cache limpo.
      queryClient.clear()
      setNoActiveMembership(true)
    }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
    window.addEventListener(AUTH_SESSION_ENDED_EVENT, endQuietly)
    window.addEventListener(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT, blockSession)
    window.addEventListener('storage', followOtherTab)
    return () => {
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
      window.removeEventListener(AUTH_SESSION_ENDED_EVENT, endQuietly)
      window.removeEventListener(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT, blockSession)
      window.removeEventListener('storage', followOtherTab)
    }
  }, [endSession, hasSession])

  // Abre uma sessão do zero (login, troca obrigatória concluída): grava o par
  // e põe o usuário na tela — síncrono, para caber dentro da trava.
  const saveNewSession = useCallback(
    (tokens: AuthTokens): SessionSnapshot => {
      // Par recém-emitido: só a forma (o `exp` não vai contra o relógio local).
      const parsedUser = readFreshTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')
      saveTokens(tokens)
      setUserState(parsedUser)
      return readSession()
    },
    [setUserState],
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
          // Sessão restrita, só em memória. O storage não é tocado: o par que
          // estiver lá pode ser a sessão viva de outra aba.
          setPendingState({
            passwordChangeToken: response.passwordChangeToken,
            reason: response.reason,
            currentPassword: credentials.password,
          })
          return 'mustChangePassword'
        }
        await loadProfile(saveNewSession(response))
        return 'session'
      } catch (error) {
        setLoginError(
          error instanceof Error
            ? error.message
            : 'Falha na autenticação. Verifique suas credenciais.',
        )
        throw error
      } finally {
        setIsLoggingIn(false)
      }
    },
    [saveNewSession, loadProfile, setPendingState],
  )

  const completePasswordChange = useCallback(
    async (newPassword: string, confirmPassword: string) => {
      if (!pending) throw new Error('Nenhuma troca de senha pendente')
      // Sob a trava; o /auth/me fica fora (um 401 ali pediria a trava de novo).
      const session = await withAuthLock(async () => {
        const tokens = await changePasswordWithRestrictedTokenApi(
          { currentPassword: pending.currentPassword, newPassword, confirmPassword },
          pending.passwordChangeToken,
        )
        // A troca foi aceita: a senha em `pending` já não vale — nenhuma nova
        // tentativa pode reenviá-la.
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
      await loadProfile(session)
    },
    [pending, saveNewSession, loadProfile, endSession, setPendingState],
  )

  const cancelPasswordChange = useCallback(() => setPendingState(null), [setPendingState])

  const isSameAsCurrent = useCallback(
    (password: string) => pending !== null && password === pending.currentPassword,
    [pending],
  )

  const changeOwnPassword = useCallback(
    async (input: ChangePasswordInput) => {
      // A API revoga os outros refresh tokens da conta (`tokenVersion`); o par
      // devolvido é a sessão que continua valendo aqui. Sob a trava, nenhum
      // refresh corre junto: as requisições concorrentes esperam e refazem
      // com o par novo.
      const owner = readSession()
      let sent = owner
      const attempt = () =>
        withAuthLock(async () => {
          sent = readSession()
          if (!sent.tokens || (owner.owner && !isSameOwner(owner))) throw new SessionEndedError()
          const tokens = await changePasswordApi(input)
          if (!isStillMine(sent)) {
            // "Sair" com a troca em voo (gravar agora ressuscitaria a sessão)
            // ou outra sessão entrou no meio. A senha MUDOU no servidor.
            if (!readSession().tokens) throw new SessionEndedError()
            throw new PasswordChangedElsewhereError()
          }
          if (!readFreshTokens(tokens)) {
            // Aceita, mas o par devolvido não serve: a sessão antiga foi
            // revogada pela própria troca — login com o aviso.
            endSession()
            setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
            throw new PasswordAlreadyChangedError()
          }
          saveTokens(tokens)
        })

      try {
        return await attempt()
      } catch (error) {
        if (!isSessionUnauthorizedError(error)) throw error
      }
      // 401 de sessão: renova FORA da trava (ou pega o par que outro caminho
      // já gravou) e tenta UMA vez mais. A recusa do refresh já encerrou a
      // sessão, com o aviso no login.
      try {
        await refreshAccessToken(sent)
      } catch (error) {
        if (isRefreshRefusal(error) || !readSession().tokens) {
          throw new SessionEndedError({ cause: error })
        }
        throw error
      }
      try {
        await attempt()
      } catch (error) {
        if (!isSessionUnauthorizedError(error)) throw error
        endSession()
        setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
        throw new SessionEndedError({ cause: error })
      }
    },
    [endSession],
  )

  const logout = useCallback(() => {
    setSessionNotice(null)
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
