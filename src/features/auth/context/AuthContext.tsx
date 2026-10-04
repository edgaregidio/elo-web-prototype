import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  changePasswordApi,
  changePasswordWithRestrictedTokenApi,
  getMeApi,
  loginApi,
} from '../api/auth-api'
import {
  AUTH_NO_ACTIVE_MEMBERSHIP_EVENT,
  AUTH_SESSION_ACCESS_CHANGED_EVENT,
  AUTH_SESSION_DEACTIVATED_EVENT,
  AUTH_SESSION_ENDED_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
  AUTH_SESSION_PASSWORD_CHANGED_EVENT,
  END_REASON_OUTCOME,
  expireIfStillMine,
  isRefreshRefusal,
  isSessionEndError,
  refreshAccessToken,
} from '../../../lib/api/api-client'
import { getUserFromToken, readFreshTokens, validateAuthTokens } from '../storage/token-storage'
import {
  isSameOwner,
  isStillMine,
  logoutNow,
  readEndReason,
  readSession,
  withAuthLock,
  type AuthLock,
  type OwnSessionEndReason,
  type SessionEndReason,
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
  SessionEndedError,
} from '../password-rules'

/**
 * Quanto o `/auth/me` pode segurar a entrada (login, troca obrigatória,
 * restauração): estourou, entra com os dados do token.
 */
const PROFILE_GATE_TIMEOUT_MS = 5_000

/**
 * O aviso do login para uma sessão que terminou enquanto a entrada esperava
 * (restauração, login, troca obrigatória), a partir do motivo gravado — o
 * mesmo `END_REASON_OUTCOME` que decide o evento. `ownerChanged`: há um par
 * de OUTRA conta no storage. `null` = fim silencioso (logout).
 */
const NOTICE_BY_OUTCOME: Record<
  (typeof END_REASON_OUTCOME)[keyof typeof END_REASON_OUTCOME],
  string | null
> = {
  [AUTH_SESSION_EXPIRED_EVENT]: PASSWORD_MESSAGES.sessionExpired,
  [AUTH_SESSION_PASSWORD_CHANGED_EVENT]: PASSWORD_MESSAGES.alreadyChanged,
  [AUTH_SESSION_ACCESS_CHANGED_EVENT]: PASSWORD_MESSAGES.accessChanged,
  [AUTH_SESSION_DEACTIVATED_EVENT]: PASSWORD_MESSAGES.ownAccountDeactivated,
  [AUTH_SESSION_ENDED_EVENT]: null,
}

function noticeFor(reason: SessionEndReason | null, ownerChanged: boolean): string | null {
  if (ownerChanged) return PASSWORD_MESSAGES.otherAccountSignedIn
  return NOTICE_BY_OUTCOME[END_REASON_OUTCOME[reason ?? 'logout']]
}

/** O desfecho do fim de sessão agora: o motivo gravado e se outra conta entrou. */
function currentEndNotice(): string | null {
  return noticeFor(readEndReason(), readSession().tokens !== null)
}

/** O usuário que a entrada põe na tela, com o que o `/auth/me` disse. */
interface ProfiledEntry {
  user: User
  noActiveMembership: boolean
  /** `false`: o `/auth/me` da entrada falhou ou estourou (dados do token). */
  profiled: boolean
}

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
   * Teardown da tela (usuário, pendente, cache, avisos de restauração), sem
   * tocar no par guardado: ele é de outra sessão viva, ou quem encerrou (a
   * recusa do refresh) já o limpou. O aviso do login fica com quem chama.
   */
  const resetUiOnly = useCallback(() => {
    queryClient.clear()
    setUserState(null)
    setNoActiveMembership(false)
    setPendingState(null)
    setRestoreFailed(false)
  }, [setUserState, setPendingState])

  /** "Sair": limpa o par NA HORA (sem esperar a trava) e a tela. */
  const logoutAndReset = useCallback(() => {
    if (readSession().tokens) logoutNow()
    resetUiOnly()
  }, [resetUiOnly])

  /**
   * `/auth/me` em segundo plano, normal (com refresh e timeout padrão): mescla
   * o perfil no usuário da tela quando chegar e aplica "sem vínculo" — só se
   * a entrada que o disparou (`shown`) ainda é a da tela, da mesma conta. Um
   * logout seguido de login (mesmo da mesma conta) põe outro usuário na tela
   * e descarta a resposta antiga; o refresh que a própria busca fizer não.
   */
  const loadProfile = useCallback(
    async (of: SessionSnapshot, shown: User) => {
      try {
        const profile = await getMeApi()
        if (!profile || !isSameOwner(of) || userRef.current !== shown) return
        setUserState(mergeProfile(shown, profile))
        if (profileHasNoActiveMembership(profile)) setNoActiveMembership(true)
      } catch {
        // Mantém os dados do token.
      }
    },
    [setUserState],
  )

  /**
   * O usuário a pôr na tela: o do token (`base`) com o `/auth/me` por cima. A
   * entrada (login, troca obrigatória, restauração) ESPERA por ele — a
   * primeira rota sai das permissões efetivas e uma conta sem vínculo cai
   * direto na tela dela, sem piscar listas com 403 —, mas no máximo
   * `PROFILE_GATE_TIMEOUT_MS`, sem refresh em cadeia e sem o aviso global de
   * "API fora do ar": estourou ou falhou, entra com os dados do token
   * (`profiled: false`, e `enter` busca o perfil em segundo plano).
   * `'ended'`: a sessão de `of` acabou durante a espera.
   */
  const profiledUser = useCallback(
    async (of: SessionSnapshot, base: User): Promise<ProfiledEntry | 'ended'> => {
      let profile: User | undefined
      try {
        profile = await getMeApi({
          timeoutMs: PROFILE_GATE_TIMEOUT_MS,
          skipRefresh: true,
          skipHealthNotification: true,
        })
      } catch {
        profile = undefined
      }
      if (!isSameOwner(of)) return 'ended'
      if (!profile) return { user: base, noActiveMembership: false, profiled: false }
      return {
        user: mergeProfile(base, profile),
        noActiveMembership: profileHasNoActiveMembership(profile),
        profiled: true,
      }
    },
    [],
  )

  /**
   * Põe a entrada na tela: usuário e "sem vínculo" juntos. Sem o perfil (o
   * `/auth/me` da entrada falhou), busca-o LOGO em segundo plano: a sessão
   * nunca fica só com os dados do token.
   */
  const enter = useCallback(
    (entry: ProfiledEntry, of: SessionSnapshot) => {
      if (entry.noActiveMembership) setNoActiveMembership(true)
      setUserState(entry.user)
      if (!entry.profiled) void loadProfile(of, entry.user)
    },
    [loadProfile, setUserState],
  )

  /**
   * Põe na tela a sessão guardada agora, depois do `/auth/me` (ver
   * `profiledUser`), só se a restauração ainda estiver ativa. `unreadable`:
   * par sem usuário legível.
   */
  const showStoredSession = useCallback(
    async (isActive: () => boolean): Promise<'shown' | 'unreadable' | 'ended'> => {
      const now = readSession()
      const storedUser = now.tokens ? getUserFromToken(now.tokens.accessToken) : null
      if (!storedUser) return 'unreadable'
      const entry = await profiledUser(now, storedUser)
      if (entry === 'ended') return 'ended'
      if (isActive()) enter(entry, now)
      return 'shown'
    },
    [profiledUser, enter],
  )

  const restoreSession = useCallback(
    async (isActive: () => boolean) => {
      const stored = readSession()
      if (stored.tokens && !validateAuthTokens(stored.tokens)) {
        // Access token vencido: renova UMA vez. Sem nova tentativa automática:
        // repetir o mesmo refresh token depois de um timeout pode bater num
        // token que o servidor já rotacionou e derrubar a sessão. Falha
        // transitória vira "sessão não confirmada" com "Tentar de novo"
        // (manual), que relê o storage — um par novo de outra aba vale.
        try {
          await refreshAccessToken(stored)
        } catch (error) {
          if (!isActive()) return
          const now = readSession()
          if (isRefreshRefusal(error)) {
            // Recusado aqui: quem recusou já limpou o par.
            resetUiOnly()
            setSessionNotice(noticeFor('expired', false))
          } else if (!now.tokens) {
            // Limpo no meio (aqui ou em outra aba): o motivo gravado decide —
            // recusa, troca de senha ou logout (silêncio).
            resetUiOnly()
            setSessionNotice(noticeFor(readEndReason(), false))
          } else if (!isStillMine(stored)) {
            // Outra aba gravou um par novo durante a restauração: ele vale —
            // ilegível, é o mesmo fim de um par ilegível guardado.
            const outcome = await showStoredSession(isActive)
            if (!isActive()) return
            if (outcome === 'unreadable') {
              resetUiOnly()
              void expireIfStillMine(now)
              setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
            } else if (outcome === 'ended') {
              resetUiOnly()
              setSessionNotice(currentEndNotice())
            }
          } else {
            // 5xx, rede, outro 4xx: os tokens ficam, mas não se entra sem
            // sessão confirmada — o login explica e oferece "Tentar de novo".
            setSessionNotice(PASSWORD_MESSAGES.sessionUnconfirmed)
            setRestoreFailed(true)
          }
          setIsInitializing(false)
          return
        }
      }
      if (!isActive()) return
      const current = readSession()
      if (current.tokens) {
        const outcome = await showStoredSession(isActive)
        if (!isActive()) return
        if (outcome === 'unreadable') {
          resetUiOnly()
          void expireIfStillMine(current)
          setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
        } else if (outcome === 'ended') {
          // A sessão acabou enquanto o `/auth/me` segurava a entrada.
          resetUiOnly()
          setSessionNotice(currentEndNotice())
        }
      }
      setIsInitializing(false)
    },
    [resetUiOnly, showStoredSession],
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
      // A recusa já limpou o par (sob a trava, conferindo o snapshot).
      resetUiOnly()
      setSessionNotice(PASSWORD_MESSAGES.sessionExpired)
    }
    // Tokens sumidos sem recusa (logout aqui ou em outra aba): fim silencioso.
    const endQuietly = () => {
      if (hasSession()) logoutAndReset()
    }
    // A troca voluntária de outra aba foi aceita, mas lá a sessão não
    // continuou: esta aba sai com "a senha já foi alterada", não "expirou".
    const endByPasswordChange = () => {
      if (!hasSession()) return
      resetUiOnly()
      setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
    }
    // Outra aba encerrou a sessão por uma escrita do próprio usuário sobre a
    // sua conta (PP-180): esta aba sai com o mesmo aviso que aquela.
    const endByOwnWrite = (reason: OwnSessionEndReason) => () => {
      if (!hasSession()) return
      resetUiOnly()
      setSessionNotice(noticeFor(reason, false))
    }
    // Outra aba mexeu no par: limpo lá encerra aqui na hora — com "expirou"
    // se ela limpou por recusa, "a senha já foi alterada" se pela troca, em
    // silêncio se por logout; OUTRA conta entrando encerra esta aba com
    // aviso, sem apagar o par dela.
    // Cada desfecho de `END_REASON_OUTCOME`: o mesmo handler para o evento
    // do api-client e para o `storage` de outra aba.
    const onEnd: Record<(typeof END_REASON_OUTCOME)[keyof typeof END_REASON_OUTCOME], () => void> =
      {
        [AUTH_SESSION_EXPIRED_EVENT]: expireSession,
        [AUTH_SESSION_ENDED_EVENT]: endQuietly,
        [AUTH_SESSION_PASSWORD_CHANGED_EVENT]: endByPasswordChange,
        [AUTH_SESSION_ACCESS_CHANGED_EVENT]: endByOwnWrite('access_changed'),
        [AUTH_SESSION_DEACTIVATED_EVENT]: endByOwnWrite('deactivated'),
      }
    const followOtherTab = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || pendingRef.current) return
      const now = readSession()
      if (!now.tokens) return onEnd[END_REASON_OUTCOME[readEndReason() ?? 'logout']]()
      const onScreen = userRef.current?.id
      if (onScreen && now.owner && now.owner !== onScreen) {
        resetUiOnly()
        setSessionNotice(PASSWORD_MESSAGES.otherAccountSignedIn)
      }
    }
    const blockSession = () => {
      // As consultas que falharam com 403 não voltam sozinhas: cache limpo.
      queryClient.clear()
      setNoActiveMembership(true)
    }
    for (const [event, handler] of Object.entries(onEnd)) window.addEventListener(event, handler)
    window.addEventListener(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT, blockSession)
    window.addEventListener('storage', followOtherTab)
    return () => {
      for (const [event, handler] of Object.entries(onEnd)) {
        window.removeEventListener(event, handler)
      }
      window.removeEventListener(AUTH_NO_ACTIVE_MEMBERSHIP_EVENT, blockSession)
      window.removeEventListener('storage', followOtherTab)
    }
  }, [resetUiOnly, logoutAndReset, hasSession])

  // Abre uma sessão do zero (login, troca obrigatória concluída): grava o par
  // — síncrono, para caber dentro da trava — e devolve o usuário do token;
  // quem chama decide quando pô-lo na tela.
  const saveNewSession = useCallback(
    (tokens: AuthTokens, lock: AuthLock): { session: SessionSnapshot; user: User } => {
      // Par recém-emitido: só a forma (o `exp` não vai contra o relógio local).
      const parsedUser = readFreshTokens(tokens)
      if (!parsedUser) throw new Error('Resposta de autenticação inválida')
      lock.save(tokens)
      return { session: lock.session, user: parsedUser }
    },
    [],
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
        const opened = await withAuthLock(async (lock) => saveNewSession(response, lock))
        // O usuário só entra na tela DEPOIS do /auth/me (ver `profiledUser`).
        const entry = await profiledUser(opened.session, opened.user)
        if (entry === 'ended') {
          // A sessão acabou nessa espera: o login diz por quê, não um erro
          // cru. Logout: nada — a tela só volta ao formulário.
          const notice = currentEndNotice()
          resetUiOnly()
          setSessionNotice(notice)
          if (notice) setLoginError(notice)
          throw new SessionEndedError()
        }
        enter(entry, opened.session)
        return 'session'
      } catch (error) {
        // `SessionEndedError`: o aviso (ou o silêncio) já foi decidido acima.
        if (!(error instanceof SessionEndedError)) {
          setLoginError(
            error instanceof Error
              ? error.message
              : 'Falha na autenticação. Verifique suas credenciais.',
          )
        }
        throw error
      } finally {
        setIsLoggingIn(false)
      }
    },
    [saveNewSession, profiledUser, enter, resetUiOnly, setPendingState],
  )

  const completePasswordChange = useCallback(
    async (newPassword: string, confirmPassword: string) => {
      if (!pending) throw new Error('Nenhuma troca de senha pendente')
      // A chamada usa o token restrito (nada a renovar) e roda FORA da trava;
      // a trava só cobre a gravação do par.
      const tokens = await changePasswordWithRestrictedTokenApi(
        { currentPassword: pending.currentPassword, newPassword, confirmPassword },
        pending.passwordChangeToken,
      )
      // A troca foi aceita: a senha em `pending` já não vale. Ela sai no MESMO
      // passo em que o usuário entra (sem passar por um estado sem sessão nem
      // pendente, que levaria a /login) — depois do /auth/me, como no login
      // (ver `profiledUser`); até lá, a trava de envio da tela impede
      // reenviá-la.
      const opened = await withAuthLock(async (lock) => {
        try {
          return saveNewSession(tokens, lock)
        } catch (error) {
          // `resetUiOnly` também descarta a pendente.
          // O par não foi gravado: o storage (se houver algo) não é desta aba.
          resetUiOnly()
          setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
          throw new PasswordAlreadyChangedError({ cause: error })
        }
      })
      const entry = await profiledUser(opened.session, opened.user)
      if (entry === 'ended') {
        // A senha JÁ mudou; a sessão nova acabou na espera do /auth/me.
        // Qualquer que seja o motivo gravado, o aviso é o do
        // `PasswordAlreadyChangedError`: a senha foi alterada.
        resetUiOnly()
        setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
        throw new PasswordAlreadyChangedError()
      }
      enter(entry, opened.session)
      setPendingState(null)
    },
    [pending, saveNewSession, profiledUser, enter, resetUiOnly, setPendingState],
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
      // outro refresh corre junto (as requisições concorrentes esperam e
      // refazem com o par novo); um 401 da própria troca renova inline.
      const owner = readSession()
      await withAuthLock(async (lock) => {
        if (!lock.session.tokens || (owner.owner && !isSameOwner(owner))) {
          resetUiOnly()
          throw new SessionEndedError()
        }
        let tokens: AuthTokens
        try {
          tokens = await changePasswordApi(input, lock)
        } catch (error) {
          // Refresh recusado ou 401 mesmo renovado: o api-client já limpou e
          // anunciou (aviso no login). Sessão sumida no meio: fim silencioso.
          // Um 401 de domínio (`CURRENT_PASSWORD_INVALID`) não toca o storage.
          // Recusa do refresh (401 ou 403) conta igual ao 401 de sessão.
          if (isSessionEndError(error)) {
            resetUiOnly()
            throw new SessionEndedError({ cause: error })
          }
          throw error
        }
        // "Sair" com a troca em voo (o logout limpa sem esperar a trava):
        // gravar agora ressuscitaria a sessão. (Outra sessão gravando no meio
        // só acontece sem Web Locks — risco aceito.)
        if (!isStillMine(lock.session)) {
          // A troca FOI aceita: o login diz que a senha mudou (como na
          // troca obrigatória).
          resetUiOnly()
          setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
          throw new SessionEndedError()
        }
        if (!readFreshTokens(tokens)) {
          // Aceita, mas o par devolvido não serve: a sessão antiga foi
          // revogada pela própria troca — login com o aviso, e as outras abas
          // saem com o mesmo motivo (não "expirou").
          resetUiOnly()
          await expireIfStillMine(lock.session, { lock, reason: 'password_changed' })
          setSessionNotice(PASSWORD_MESSAGES.alreadyChanged)
          throw new PasswordAlreadyChangedError()
        }
        lock.save(tokens)
      })
    },
    [resetUiOnly],
  )

  /**
   * Escrita do próprio usuário sobre a sua conta que a API faz revogar a
   * sessão (PP-180: o `tokenVersion` sobe, e o access token antigo leva 401
   * já na PRÓXIMA requisição — o refresh token também morre, então renovar não
   * adianta). A escrita roda sob a trava de credencial, como a troca
   * voluntária: nenhum refresh corre junto (as requisições que levarem 401
   * esperam por ela) e um 401 da própria escrita renova inline. Aceita, o par
   * é limpo AINDA sob a trava, com o motivo: as requisições que esperavam
   * acham o storage vazio e desistem sem mandar o token antigo nem tentar o
   * refresh (nada de "sua sessão expirou" nem erro genérico), as outras abas
   * saem com o mesmo aviso, e o login diz o que houve.
   * Falha da escrita: nada é encerrado (o 401 de sessão segue o caminho de
   * sempre e vira `SessionEndedError`, já avisado).
   */
  const endOwnSessionAfter = useCallback(
    async <T,>(write: (lock: AuthLock) => Promise<T>, reason: OwnSessionEndReason): Promise<T> => {
      const owner = readSession()
      return withAuthLock(async (lock) => {
        if (!lock.session.tokens || (owner.owner && !isSameOwner(owner))) {
          resetUiOnly()
          throw new SessionEndedError()
        }
        let result: T
        try {
          result = await write(lock)
        } catch (error) {
          if (isSessionEndError(error)) {
            resetUiOnly()
            throw new SessionEndedError({ cause: error })
          }
          throw error
        }
        // A escrita valeu: o par deste snapshot já não vale no servidor.
        // "Sair" com ela em voo (o logout não espera a trava): o par já foi
        // limpo, e o fim fica silencioso, como o usuário pediu.
        const ended = await expireIfStillMine(lock.session, { lock, reason })
        resetUiOnly()
        if (ended) setSessionNotice(noticeFor(reason, false))
        return result
      })
    },
    [resetUiOnly],
  )

  const dismissRestoreNotice = useCallback(() => {
    setSessionNotice(null)
    setRestoreFailed(false)
  }, [])

  const logout = useCallback(() => {
    setSessionNotice(null)
    logoutAndReset()
  }, [logoutAndReset])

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
        endOwnSessionAfter,
        sessionNotice,
        restoreFailed,
        retrySessionRestore,
        dismissRestoreNotice,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
