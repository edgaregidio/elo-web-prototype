import React, { useCallback, useEffect, useState } from 'react'
import { changePasswordApi, getMeApi, loginApi, refreshTokenApi } from '../api/auth-api'
import {
  AUTH_NO_ACTIVE_MEMBERSHIP_EVENT,
  AUTH_PASSWORD_CHANGE_REQUIRED_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
} from '../../../lib/api/api-client'
import {
  clearTokens,
  getTokens,
  isTokenExpired,
  saveTokens,
  validateAuthTokens,
} from '../storage/token-storage'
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
import { PASSWORD_MESSAGES } from '../password-rules'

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
        const refreshedTokens = await refreshTokenApi({
          refreshToken: storedTokens.refreshToken,
        })
        const refreshedUser = validateAuthTokens(refreshedTokens)
        if (!refreshedUser) throw new Error('Resposta de autenticação inválida')

        saveTokens(refreshedTokens)
        if (active) setUser(refreshedUser)

        await loadProfile(isActive)
      } catch {
        clearTokens()
        queryClient.clear()
        if (active) setUser(null)
      } finally {
        if (active) setIsInitializing(false)
      }
    }

    void restoreSession()
    return () => {
      active = false
    }
  }, [loadProfile])

  useEffect(() => {
    const expireSession = () => {
      queryClient.clear()
      setUser(null)
      setNoActiveMembership(false)
    }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
    return () => window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
  }, [])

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

  useEffect(() => {
    const requirePasswordChange = () => {
      clearTokens()
      queryClient.clear()
      setUser(null)
      setNoActiveMembership(false)
      setPending(null)
      setSessionNotice(PASSWORD_MESSAGES.adminRequired)
    }
    window.addEventListener(AUTH_PASSWORD_CHANGE_REQUIRED_EVENT, requirePasswordChange)
    return () =>
      window.removeEventListener(AUTH_PASSWORD_CHANGE_REQUIRED_EVENT, requirePasswordChange)
  }, [])

  // Mesmo caminho para toda resposta que É uma sessão: login normal, troca
  // obrigatória concluída e troca voluntária (que devolve um par novo).
  const startSession = useCallback(
    async (tokens: AuthTokens) => {
      const parsedUser = validateAuthTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')
      saveTokens(tokens)
      setUser((prev) => (prev ? { ...prev, ...parsedUser } : parsedUser))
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
      const tokens = await changePasswordApi(
        { currentPassword: pending.currentPassword, newPassword, confirmPassword },
        pending.passwordChangeToken,
      )
      await startSession(tokens)
      setPending(null)
    },
    [pending, startSession],
  )

  const cancelPasswordChange = useCallback(() => setPending(null), [])

  const changeOwnPassword = useCallback(
    async (input: ChangePasswordInput) => {
      const tokens = getTokens()
      if (!tokens) throw new Error('Sessão ausente')

      // /conta não faz nenhuma chamada de API: um usuário parado ali além dos
      // 15 min do access token chegaria aqui com ele vencido, mesmo com o
      // refresh token (dias de validade) ainda bom. Sem isto, a troca usaria
      // `skipAuth` e um 401 do access token vencido seria lido como sessão
      // morta — derrubando uma sessão que o refresh salvaria.
      let bearer = tokens.accessToken
      if (isTokenExpired(bearer)) {
        try {
          const refreshed = await refreshTokenApi({ refreshToken: tokens.refreshToken })
          saveTokens(refreshed)
          bearer = refreshed.accessToken
        } catch (error) {
          // Refresh token também não vale mais: mesma limpeza do `logout()`.
          clearTokens()
          queryClient.clear()
          setUser(null)
          setNoActiveMembership(false)
          setPending(null)
          throw error
        }
      }

      // A API revoga os outros refresh tokens da conta (`tokenVersion`); o par
      // devolvido é a sessão que continua valendo aqui.
      await startSession(await changePasswordApi(input, bearer))
    },
    [startSession],
  )

  const clearSessionNotice = useCallback(() => setSessionNotice(null), [])

  const logout = useCallback(() => {
    clearTokens()
    queryClient.clear()
    setUser(null)
    setNoActiveMembership(false)
    setPending(null)
  }, [])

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
        changeOwnPassword,
        sessionNotice,
        clearSessionNotice,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
