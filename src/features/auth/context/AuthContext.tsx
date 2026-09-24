import React, { useCallback, useEffect, useState } from 'react'
import { getMeApi, loginApi, refreshTokenApi } from '../api/auth-api'
import {
  AUTH_NO_ACTIVE_MEMBERSHIP_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
} from '../../../lib/api/api-client'
import { clearTokens, getTokens, saveTokens, validateAuthTokens } from '../storage/token-storage'
import type { AuthTokens, LoginCredentials, User } from '../types/auth.types'
import { AuthContext } from './auth-context'
import { queryClient } from '../../../lib/query/query-client'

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

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      setIsLoggingIn(true)
      setLoginError(null)
      setNoActiveMembership(false)

      try {
        // PP-45 Task 2 reescreve este fluxo para tratar `LoginResponse`
        // (PasswordChangeRequired) de verdade; aqui só preservamos a
        // compilação enquanto o tipo de retorno de `loginApi` já mudou.
        const tokens = (await loginApi(credentials)) as AuthTokens
        const parsedUser = validateAuthTokens(tokens)
        if (!parsedUser) throw new Error('Resposta de autenticação inválida')

        saveTokens(tokens)
        setUser(parsedUser)

        await loadProfile(() => true)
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
    [loadProfile],
  )

  const logout = useCallback(() => {
    clearTokens()
    queryClient.clear()
    setUser(null)
    setNoActiveMembership(false)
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
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
