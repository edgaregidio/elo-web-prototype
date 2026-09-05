import React, { useCallback, useEffect, useState } from 'react'
import { getMeApi, loginApi, refreshTokenApi } from '../api/auth-api'
import { AUTH_SESSION_EXPIRED_EVENT } from '../../../lib/api/api-client'
import { clearTokens, getTokens, saveTokens, validateAuthTokens } from '../storage/token-storage'
import type { LoginCredentials, User } from '../types/auth.types'
import { AuthContext } from './auth-context'
import { queryClient } from '../../../lib/query/query-client'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isInitializing, setIsInitializing] = useState(true)
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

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
        // Buscar dados completos do perfil do próprio usuário via API /auth/me (sem precisar de canManageUsers)
        try {
          const profileData = await getMeApi()
          if (active && profileData) {
            setUser((prev) =>
              prev
                ? {
                    ...prev,
                    name: profileData.name,
                    email: profileData.email,
                    role: profileData.role,
                    login: profileData.login,
                    pagana: profileData.pagana,
                    establishment: profileData.establishment ?? prev.establishment,
                    establishmentId:
                      profileData.establishment?.id ??
                      profileData.establishmentId ??
                      prev.establishmentId,
                    permissions: profileData.permissions ?? prev.permissions,
                    capabilities: profileData.capabilities ?? prev.capabilities,
                  }
                : prev,
            )
          }
        } catch {
          // Mantém dados obtidos do token se a chamada de perfil falhar
        }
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

        try {
          const profileData = await getMeApi()
          if (active && profileData) {
            setUser((prev) =>
              prev
                ? {
                    ...prev,
                    name: profileData.name,
                    email: profileData.email,
                    role: profileData.role,
                    login: profileData.login,
                    pagana: profileData.pagana,
                    establishment: profileData.establishment ?? prev.establishment,
                    establishmentId:
                      profileData.establishment?.id ??
                      profileData.establishmentId ??
                      prev.establishmentId,
                    permissions: profileData.permissions ?? prev.permissions,
                    capabilities: profileData.capabilities ?? prev.capabilities,
                  }
                : prev,
            )
          }
        } catch {
          // Fallback
        }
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
  }, [])

  useEffect(() => {
    const expireSession = () => {
      queryClient.clear()
      setUser(null)
    }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
    return () => window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, expireSession)
  }, [])

  const login = useCallback(async (credentials: LoginCredentials) => {
    setIsLoggingIn(true)
    setLoginError(null)

    try {
      const tokens = await loginApi(credentials)
      const parsedUser = validateAuthTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')

      saveTokens(tokens)
      setUser(parsedUser)

      try {
        const profileData = await getMeApi()
        if (profileData) {
          setUser((prev) =>
            prev
              ? {
                  ...prev,
                  name: profileData.name,
                  email: profileData.email,
                  role: profileData.role,
                  login: profileData.login,
                  pagana: profileData.pagana,
                  establishment: profileData.establishment ?? prev.establishment,
                  establishmentId:
                    profileData.establishment?.id ??
                    profileData.establishmentId ??
                    prev.establishmentId,
                  permissions: profileData.permissions ?? prev.permissions,
                  capabilities: profileData.capabilities ?? prev.capabilities,
                }
              : prev,
          )
        }
      } catch {
        // Fallback
      }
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
  }, [])

  const logout = useCallback(() => {
    clearTokens()
    queryClient.clear()
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isInitializing,
        isLoggingIn,
        loginError,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
