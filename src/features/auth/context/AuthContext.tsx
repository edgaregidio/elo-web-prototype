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
  deferSessionRefusalsUntil,
  isRefreshRefusal,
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
} from '../password-rules'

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
  const endSession = useCallback(() => {
    bumpSessionEpoch()
    clearTokens()
    queryClient.clear()
    setUserState(null)
    setNoActiveMembership(false)
    setPendingState(null)
  }, [setUserState, setPendingState])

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
          setUserState(storedUser)
          setIsInitializing(false)
        }
        await loadProfile(isActive)
        return
      }

      try {
        // Refresh sob o lock compartilhado do api-client: uma requisição que
        // já esteja renovando o mesmo token não gasta o refresh token de novo.
        // Ele próprio grava o par novo e, se o refresh for recusado, limpa os
        // tokens e dispara o evento de fim de sessão (que este provider
        // ignora aqui: ainda não há sessão na tela).
        await refreshAccessToken()
        const refreshedTokens = getTokens()
        const refreshedUser = refreshedTokens ? validateAuthTokens(refreshedTokens) : null
        if (!refreshedUser) throw new Error('Resposta de autenticação inválida')

        if (active) setUserState(refreshedUser)

        await loadProfile(isActive)
      } catch (error) {
        if (!active) return
        const current = getTokens()
        if (current && current.refreshToken !== storedTokens.refreshToken) {
          // Outro caminho (outra aba) gravou um par novo enquanto a
          // restauração renovava: a falha é do par antigo, a sessão segue com
          // o novo — nunca apagar os tokens dela.
          const currentUser = getUserFromToken(current.accessToken)
          if (currentUser) {
            setUserState(currentUser)
            void loadProfile(isActive)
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
        // 408, 429, 5xx ou rede: nada diz que a sessão acabou, então os tokens
        // ficam para a próxima tentativa — mas o usuário não entra sem uma
        // sessão confirmada (o access token guardado já está vencido; chamar
        // a API com ele só repetiria o refresh que acabou de falhar). O login
        // explica.
        setSessionNotice(PASSWORD_MESSAGES.sessionUnconfirmed)
      } finally {
        if (active) setIsInitializing(false)
      }
    }

    void restoreSession()
    return () => {
      active = false
    }
  }, [loadProfile, endSession, setUserState])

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
    const followOtherTab = (event: StorageEvent) => {
      if (event.storageArea === localStorage && getTokens() === null && !pendingRef.current) {
        endQuietly()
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
  const startSession = useCallback(
    async (tokens: AuthTokens) => {
      const parsedUser = validateAuthTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')
      bumpSessionEpoch()
      const epoch = currentSessionEpoch()
      saveTokens(tokens)
      setUserState(parsedUser)
      // O perfil só entra se ESTA sessão ainda é a da tela (um logout ou novo
      // login durante o /auth/me não recebe o perfil da sessão anterior).
      await loadProfile(() => currentSessionEpoch() === epoch)
    },
    [loadProfile, setUserState],
  )

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<'session' | 'mustChangePassword'> => {
      setIsLoggingIn(true)
      setLoginError(null)
      setNoActiveMembership(false)
      setPendingState(null)
      setSessionNotice(null)

      try {
        const response = await loginApi(credentials)
        if (isPasswordChangeRequired(response)) {
          // Começa outra "sessão" (a restrita): nenhum par de uma sessão
          // anterior fica no storage, e respostas antigas são descartadas.
          clearTokens()
          bumpSessionEpoch()
          setPendingState({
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
    [startSession, setPendingState],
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
      setPendingState(null)
      try {
        await startSession(tokens)
      } catch (error) {
        endSession()
        setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
        throw new PasswordAlreadyChangedError({ cause: error })
      }
    },
    [pending, startSession, endSession, setPendingState],
  )

  const cancelPasswordChange = useCallback(() => setPendingState(null), [setPendingState])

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
      const subject = tokenSubject(getTokens()?.accessToken)
      // Enquanto a troca está em voo, uma recusa de refresh (o par velho que
      // a própria troca revoga) só é decidida quando ela terminar.
      await deferSessionRefusalsUntil(
        (async () => {
          const tokens = await changePasswordApi(input)
          const stored = getTokens()
          if (stored === null) {
            // "Sair" com a troca em voo: gravar o par agora ressuscitaria a
            // sessão. A senha mudou no servidor, mas não há sessão: 401 calado.
            throw new ApiError({ message: 'Sessão encerrada', status: 401 })
          }
          if (
            currentSessionEpoch() !== epoch ||
            (subject !== null && tokenSubject(stored.accessToken) !== subject)
          ) {
            // Outra sessão entrou no meio (novo login aqui, outra conta em
            // outra aba): o par não é desta. A senha MUDOU no servidor.
            throw new PasswordChangedElsewhereError()
          }
          if (!validateAuthTokens(tokens)) {
            // A troca foi ACEITA, mas o par devolvido não serve: a sessão
            // antiga foi revogada pela própria troca. Mesmo desfecho da troca
            // obrigatória: login com o aviso de que a senha já mudou.
            endSession()
            setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
            throw new PasswordAlreadyChangedError()
          }
          saveTokens(tokens)
        })(),
      )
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
