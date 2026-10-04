import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  changePasswordApi,
  changePasswordWithRestrictedTokenApi,
  getMeApi,
  loginApi,
} from '../api/auth-api'
import {
  AUTH_NO_ACTIVE_MEMBERSHIP_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
  refreshAccessToken,
} from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import {
  clearTokens,
  getTokens,
  getUserFromToken,
  saveTokens,
  validateAuthTokens,
} from '../storage/token-storage'
import { bumpSessionEpoch, currentSessionEpoch } from '../storage/session-epoch'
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
import { PASSWORD_MESSAGES, PasswordAlreadyChangedError } from '../password-rules'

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
  // Para o listener de fim de sessão saber se ainda há sessão na tela: um
  // usuário logado ou uma troca obrigatória pendente.
  const hasSession = useRef(false)
  useEffect(() => {
    hasSession.current = user !== null || pending !== null
  }, [user, pending])

  /**
   * O ÚNICO teardown de sessão do provider: logout, sessão expirada (inclui a
   * conta marcada pelo administrador, que a API encerra revogando o refresh) e
   * troca obrigatória que não subiu passam todos por aqui, para nenhum deles
   * esquecer um pedaço (tokens, cache, pendente). O aviso do login fica com
   * quem chama: logout voluntário não deixa aviso.
   */
  const endSession = useCallback(() => {
    // Síncrono: um evento de fim de sessão que chegue antes do próximo render
    // já encontra a sessão encerrada (o effect abaixo só alcança depois).
    hasSession.current = false
    bumpSessionEpoch()
    clearTokens()
    queryClient.clear()
    setUser(null)
    setNoActiveMembership(false)
    setPending(null)
  }, [])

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

  useEffect(() => {
    let active = true
    const isActive = () => active

    async function restoreSession() {
      const storedTokens = getTokens()
      if (!storedTokens) {
        if (active) setIsInitializing(false)
        return
      }

      const storedUser = validateAuthTokens(storedTokens)
      if (storedUser) {
        if (active) {
          setUser(storedUser)
          setIsInitializing(false)
        }
        await loadProfile(isActive)
        return
      }

      try {
        // Refresh sob o lock compartilhado do api-client: uma requisição que
        // já esteja renovando o mesmo token não gasta o refresh token de novo.
        // Ele próprio grava o par novo e, num 401/403, limpa os tokens e
        // dispara o evento de fim de sessão.
        await refreshAccessToken()
        const refreshedTokens = getTokens()
        const refreshedUser = refreshedTokens ? validateAuthTokens(refreshedTokens) : null
        if (!refreshedUser) throw new Error('Resposta de autenticação inválida')

        if (active) setUser(refreshedUser)

        await loadProfile(isActive)
      } catch (error) {
        const sessionRefused =
          !(error instanceof ApiError) || error.isUnauthorized || error.isForbidden
        if (!sessionRefused) {
          // Só 401/403 (ou resposta inválida) dizem que a sessão acabou — a
          // mesma regra do `executeRefresh`. Rede/timeout/5xx e outros 4xx
          // (429, 408…) não: o refresh token pode continuar valendo. Mantém
          // os tokens e o usuário do token guardado; a próxima requisição
          // renova pelo ciclo normal. O perfil (nome,
          // papel, capabilities, vínculos) não vem no JWT: busca já, sem
          // esperar — `loadProfile` engole a falha se a API seguir fora.
          const storedUser = getUserFromToken(storedTokens.accessToken)
          if (active && storedUser) {
            setUser(storedUser)
            void loadProfile(isActive)
          }
        } else if (active) {
          // Teardown da restauração fica SÓ aqui: durante ela ainda não há
          // usuário na tela, e o listener de AUTH_SESSION_EXPIRED_EVENT ignora
          // o evento que o refresh recusado dispara. Refresh recusado (401/403)
          // é sessão vencida, e o login diz isso.
          endSession()
          if (error instanceof ApiError) setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
        } else {
          clearTokens()
        }
      } finally {
        if (active) setIsInitializing(false)
      }
    }

    void restoreSession()
    return () => {
      active = false
    }
  }, [loadProfile, endSession])

  useEffect(() => {
    // Sessão encerrada pela API (refresh recusado) ou storage limpo por outra
    // aba: o login diz por quê. Sem sessão na tela (logout nesta aba com
    // requisição em voo, ou restauração em andamento) não há o que encerrar
    // nem aviso a dar — "sessão expirou" seria falso para quem clicou Sair.
    const expireSession = () => {
      if (!hasSession.current) return
      endSession()
      setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
    }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
    return () => window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
  }, [endSession])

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
  const startSession = useCallback(
    async (tokens: AuthTokens) => {
      const parsedUser = validateAuthTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')
      bumpSessionEpoch()
      hasSession.current = true
      saveTokens(tokens)
      setUser(parsedUser)
      await loadProfile(() => true)
    },
    [loadProfile],
  )

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<'session' | 'mustChangePassword'> => {
      setIsLoggingIn(true)
      setLoginError(null)
      setNoActiveMembership(false)
      setPending(null)
      setSessionNotice(null)

      try {
        const response = await loginApi(credentials)
        if (isPasswordChangeRequired(response)) {
          setPending({
            passwordChangeToken: response.passwordChangeToken,
            reason: response.reason,
            currentPassword: credentials.password,
          })
          return 'mustChangePassword'
        }
        await startSession(response)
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
    [startSession],
  )

  const completePasswordChange = useCallback(
    async (newPassword: string, confirmPassword: string) => {
      if (!pending) throw new Error('Nenhuma troca de senha pendente')
      const tokens = await changePasswordWithRestrictedTokenApi(
        { currentPassword: pending.currentPassword, newPassword, confirmPassword },
        pending.passwordChangeToken,
      )
      // A troca foi aceita: a senha guardada em `pending` já não vale. Limpar
      // AGORA garante que nenhuma nova tentativa a reenvie.
      setPending(null)
      try {
        await startSession(tokens)
      } catch (error) {
        endSession()
        setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
        throw new PasswordAlreadyChangedError({ cause: error })
      }
    },
    [pending, startSession, endSession],
  )

  const cancelPasswordChange = useCallback(() => setPending(null), [])

  const isSameAsCurrent = useCallback(
    (password: string) => pending !== null && password === pending.currentPassword,
    [pending],
  )

  const changeOwnPassword = useCallback(
    async (input: ChangePasswordInput) => {
      // Chamada autenticada normal: access token vencido (sessão ociosa em
      // /conta) é renovado pelo refresh compartilhado do api-client, e o fim
      // de sessão, se o refresh for recusado, vem pelo evento de sempre.
      // A API revoga os outros refresh tokens da conta (`tokenVersion`); o par
      // devolvido é a sessão que continua valendo aqui.
      const epoch = currentSessionEpoch()
      const tokens = await changePasswordApi(input)
      // A sessão que pediu a troca acabou com ela em voo ("Sair", fim de
      // sessão anunciado, ou até um novo login depois disso): gravar o par
      // agora a ressuscitaria — ou trocaria a sessão de outra pessoa. A senha
      // mudou no servidor, mas não há sessão para continuar: 401 calado.
      if (currentSessionEpoch() !== epoch || getTokens() === null) {
        throw new ApiError({ message: 'Sessão encerrada', status: 401 })
      }
      if (!validateAuthTokens(tokens)) {
        // A troca foi ACEITA, mas o par devolvido não serve: a sessão antiga
        // foi revogada pela própria troca. Mesmo desfecho da troca obrigatória:
        // login com o aviso de que a senha já mudou.
        endSession()
        setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
        throw new PasswordAlreadyChangedError()
      }
      saveTokens(tokens)
      // Trocar a senha não muda quem o usuário é: o `user` em tela (perfil do
      // /auth/me) fica como está — o JWT não traz nome nem papel. Sem
      // `loadProfile`: o "Senha alterada" não espera uma requisição a mais.
    },
    [endSession],
  )

  const logout = endSession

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
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
