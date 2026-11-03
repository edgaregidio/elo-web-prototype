import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  changePasswordApi,
  changePasswordWithRestrictedTokenApi,
  getMeApi,
  loginApi,
  logoutApi,
} from '../api/auth-api'
import {
  AUTH_NO_ACTIVE_MEMBERSHIP_EVENT,
  AUTH_SESSION_ACCESS_CHANGED_EVENT,
  AUTH_SESSION_ACCESS_MAY_HAVE_CHANGED_EVENT,
  AUTH_SESSION_DEACTIVATED_EVENT,
  AUTH_SESSION_EMAIL_CHANGED_EVENT,
  AUTH_SESSION_EMAIL_CHANGE_UNCONFIRMED_EVENT,
  AUTH_SESSION_REVOKED_EVENT,
  AUTH_SESSION_ENDED_EVENT,
  AUTH_SESSION_EXPIRED_EVENT,
  AUTH_SESSION_PASSWORD_CHANGED_EVENT,
  END_REASON_OUTCOME,
  expireIfStillMine,
  isRefreshRefusal,
  isSessionEndError,
  isSessionUnauthorizedError,
  refreshAccessToken,
} from '../../../lib/api/api-client'
import { isNoReliableAnswer, isWriteOutcomeUnknown } from '../../../lib/api/api-error'
import { SESSION_REFUSAL_CODES, isSessionRefusalProof, ownWriteEndReason } from '../session-refusal'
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
import { AuthContext, type OwnAccountWriteOutcome } from './auth-context'
import { queryClient } from '../../../lib/query/query-client'
import { claimStoredListStates, clearStoredListStates } from '../../../lib/list-state-storage'
import { clearEmailBannerDismissal } from '../email-verification'
import { clearResendFeedbacks } from '../hooks/resend-email-verification-store'
import { ApiError } from '../../../lib/api/api-error'
import { userMessageOf } from '../../../lib/errors'
import { sameEmail } from '../../../lib/email'
import {
  PASSWORD_MESSAGES,
  PasswordAlreadyChangedError,
  SessionEndedError,
} from '../password-rules'
import { SESSION_END_NOTICES } from '../session-end-notices'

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
type EndOutcome = (typeof END_REASON_OUTCOME)[keyof typeof END_REASON_OUTCOME]

// Os textos vêm do mesmo catálogo da fila de avisos do login
// (`session-end-notices.ts`): o aviso desta tela e o da fila dizem o mesmo.
const NOTICE_BY_OUTCOME: Record<EndOutcome, string | null> = {
  [AUTH_SESSION_EXPIRED_EVENT]: SESSION_END_NOTICES.expired.message,
  [AUTH_SESSION_PASSWORD_CHANGED_EVENT]: SESSION_END_NOTICES.password_changed.message,
  [AUTH_SESSION_ACCESS_CHANGED_EVENT]: SESSION_END_NOTICES.access_changed.message,
  [AUTH_SESSION_DEACTIVATED_EVENT]: SESSION_END_NOTICES.deactivated.message,
  [AUTH_SESSION_EMAIL_CHANGED_EVENT]: SESSION_END_NOTICES.email_changed.message,
  [AUTH_SESSION_EMAIL_CHANGE_UNCONFIRMED_EVENT]:
    SESSION_END_NOTICES.email_change_unconfirmed.message,
  [AUTH_SESSION_ACCESS_MAY_HAVE_CHANGED_EVENT]: SESSION_END_NOTICES.access_may_have_changed.message,
  [AUTH_SESSION_REVOKED_EVENT]: SESSION_END_NOTICES.session_revoked.message,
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

/**
 * `GET /auth/me` com o par guardado, no formato do "portão": prazo curto
 * (`PROFILE_GATE_TIMEOUT_MS`), sem refresh pelo api-client (sem refresh em
 * cadeia; numa escrita própria, uma recusa ali anunciaria "expirou" ou a
 * revogação sem prova) e sem o aviso global de "API fora do ar". A entrada
 * (login, troca obrigatória, restauração) e a sondagem da escrita própria
 * usam o mesmo.
 */
function fetchGatedProfile(): Promise<User> {
  return getMeApi({
    timeoutMs: PROFILE_GATE_TIMEOUT_MS,
    skipRefresh: true,
    skipHealthNotification: true,
  })
}

/**
 * O que uma escrita própria recebe de `runOwnCredentialWrite`: a trava e o
 * `endUi`, que encerra a TELA (reset e aviso) só se ela ainda é a da sessão
 * que começou a escrita.
 */
interface OwnWriteScope {
  lock: AuthLock
  endUi: (notice?: string | null) => void
}

/** O que a sondagem depois de uma escrita própria concluiu (ver `checkOwnSession`). */
type OwnSessionState =
  | { kind: 'alive'; profile: User }
  | { kind: 'ended'; reason: OwnSessionEndReason | 'expired' }
  | { kind: 'unknown' }

/**
 * O e-mail digitado no login nomeia esta conta? PP-250: a API acha a conta
 * por `lower(email) = lower(trim(valor))` (`resolveLoginUser`, voucher-api) —
 * a mesma comparação aqui (`sameEmail`): sem as pontas e sem caixa. Casa com o
 * `email` da conta e, enquanto o perfil não chegou (o token pode não trazer o
 * e-mail), com o `login`, que é uma cópia dele desde a PP-250.
 */
function typedNamesAccount(
  typed: string,
  account: { email?: string | null; login?: string | null } | null | undefined,
): boolean {
  return sameEmail(typed, account?.email) || sameEmail(typed, account?.login)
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
    avatarUrl: profile.avatarUrl,
    phone: profile.phone,
    pagana: profile.pagana,
    // PP-250: a troca de e-mail pedida por um administrador e ainda não
    // confirmada (`null` sem nenhuma).
    pendingEmail: profile.pendingEmail,
    // PP-248: sempre o que o `/auth/me` disse — uma troca de e-mail volta a
    // `false`, e o aviso reaparece.
    emailVerified: profile.emailVerified,
    emailVerifiedAt: profile.emailVerifiedAt,
    // A chave da validação no ambiente: sem ela, nada de aviso nem selo.
    emailVerificationEnabled: profile.emailVerificationEnabled,
    establishment: profile.establishment ?? prev.establishment,
    establishmentId: profile.establishment?.id ?? profile.establishmentId ?? prev.establishmentId,
    permissions: profile.permissions ?? prev.permissions,
    capabilities: profile.capabilities ?? prev.capabilities,
    memberships: profile.memberships ?? prev.memberships,
    cities: profile.cities ?? prev.cities,
    // PP-91: o contador do sino vem só do /auth/me.
    notifications: profile.notifications ?? prev.notifications,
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
    // Antes de qualquer tela ler os filtros guardados: os de outra conta
    // nesta aba não valem para quem entra.
    if (next) claimStoredListStates(next.id)
    userRef.current = next
    setUser(next)
  }, [])
  const setPendingState = useCallback((next: PendingPasswordChange | null) => {
    pendingRef.current = next
    setPending(next)
  }, [])
  const hasSession = useCallback(() => userRef.current !== null || pendingRef.current !== null, [])
  // Os e-mails digitados dos `login()` em andamento: um login
  // de OUTRA conta ocupa a tela da escrita velha (ver `endUi`).
  const loginsInFlight = useRef<string[]>([])
  /**
   * A tela é de uma troca obrigatória pendente e não há par no storage (a
   * sessão restrita só vive em memória): nenhuma requisição dela anuncia fim
   * de sessão, então um anúncio agora é de uma requisição VELHA, de antes do
   * "Sair" — a mesma condição do `followOtherTab`.
   */
  const screenTakenByNewEntry = useCallback(
    () => pendingRef.current !== null && !readSession().tokens,
    [],
  )

  /**
   * Teardown da tela (usuário, pendente, cache, avisos de restauração), sem
   * tocar no par guardado: ele é de outra sessão viva, ou quem encerrou (a
   * recusa do refresh) já o limpou. O aviso do login fica com quem chama.
   */
  const resetUiOnly = useCallback(() => {
    queryClient.clear()
    // Os filtros das listas são da sessão que acabou. Aqui, e não só em
    // `clearTokens`: a aba que SEGUE o fim da sessão de outra aba passa só por
    // este teardown, e a próxima conta herdaria a busca (nome, CPF) da anterior.
    clearStoredListStates()
    // O aviso de e-mail não validado fechado vale só até a próxima sessão.
    clearEmailBannerDismissal()
    // O "Link enviado para X" é da sessão que acabou (a espera fica: é da conta).
    clearResendFeedbacks()
    setUserState(null)
    setNoActiveMembership(false)
    setPendingState(null)
    setRestoreFailed(false)
  }, [setUserState, setPendingState])

  /**
   * "Sair": limpa o par NA HORA (sem esperar a trava) e a tela.
   *
   * PP-446: também revoga a sessão no servidor (PP-444) — sem isso o refresh
   * token continuava bom por ~30 dias depois do "Sair". O `if (tokens)` já
   * existia para não chamar `logoutNow()` de novo sobre um par que já foi
   * limpo; ele também é, por construção, o discriminador certo para a
   * chamada de rede nova: todo caminho que só REAGE a um logout que já
   * aconteceu — `endQuietly` (mesma aba, evento silencioso) e
   * `followOtherTab` (aba que não clicou em "Sair") — chega aqui com o par
   * JÁ vazio, porque é reação à limpeza, não a causa dela. Só a aba que
   * iniciou o "Sair" ainda tem o par para capturar, então só ela chama
   * `logoutApi`. Erro (rede, 401, 404 de API antiga) é engolido de
   * propósito — a sessão local sai do mesmo jeito.
   */
  const logoutAndReset = useCallback(() => {
    const { tokens } = readSession()
    if (tokens) {
      logoutNow()
      void logoutApi(tokens.refreshToken).catch(() => undefined)
    }
    resetUiOnly()
    // Sem aviso novo: um aviso velho não pode reaparecer no próximo login.
    setSessionNotice(null)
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
   * Relê o `/auth/me` da sessão na tela e aplica o perfil (PP-248: o e-mail
   * acabou de ser validado, ou o servidor disse que já estava). Mesmas guardas
   * do `loadProfile`: outra conta ou outra entrada na tela descartam a
   * resposta; uma falha mantém o perfil que já está lá.
   */
  const refreshProfile = useCallback(async () => {
    const shown = userRef.current
    if (!shown) return
    await loadProfile(readSession(), shown)
  }, [loadProfile])

  /**
   * PP-250 — depois de uma confirmação de e-mail aceita com sessão na tela:
   * a sessão sobreviveu? Uma confirmação comum (PP-247) não mexe nela, e o
   * perfil relido tira o aviso de e-mail não validado. Mas o link de uma
   * TROCA pendente muda a credencial e a API encerra todas as sessões da conta
   * (sobe o `tokenVersion`): a prova é o `SESSION_REVOKED` — no `/auth/me` ou,
   * com o access token vencido, no refresh (`quiet`, quem decide é aqui).
   * Revogada com a prova da página (`confirmed`): limpa o par com o motivo
   * `email_changed`, reseta a tela e deixa o aviso "entre com o e-mail novo"
   * no login — nunca "sua sessão expirou". Revogada SEM essa prova (a volta
   * para a aba, um "já usado" de outro lugar): o `SESSION_REVOKED` também sai
   * de acessos, vínculos ou senha, e o e-mail novo pode ainda não valer — o
   * motivo é `email_change_unconfirmed`, com aviso neutro ("se você confirmou
   * o e-mail novo, entre com ele; se não, use o atual").
   *
   * Só conclui `email_changed` se a tela SABIA de uma troca pendente
   * (`shown.pendingEmail`) antes da confirmação: o `SESSION_REVOKED` sai de
   * qualquer subida do `tokenVersion` (ver `session-refusal.ts`), e sem troca
   * pendente ele segue o caminho normal (`loadProfile`: motivo
   * `session_revoked`, aviso neutro), que aqui devolve `'signedOut'`, nunca `'ended'`.
   *
   * Com troca pendente, uma falha transitória (rede, timeout, 5xx) tenta a
   * MESMA sondagem de novo — portão, refresh em `quiet` — em vez do
   * `loadProfile`: o refresh dele, recusado pela troca aplicada, limparia o
   * par com o motivo `expired`. Sem resposta de novo, deixa a tela como está —
   * a não ser que a página traga o 204 (`confirmed`): com troca pendente na
   * tela, a troca PODE ter sido aplicada e a sessão revogada — encerra em vez
   * de manter uma tela que vai acabar "expirada", mas com o aviso NEUTRO
   * (`email_change_unconfirmed`): a página é pública e o link pode ser de
   * outra conta, então só a revogação vista prova `email_changed`.
   */
  const settleSessionAfterEmailConfirm = useCallback(
    async (
      options: { confirmed?: boolean } = {},
    ): Promise<'alive' | 'ended' | 'endedUnconfirmed' | 'signedOut'> => {
      const shown = userRef.current
      const of = readSession()
      if (!shown || !of.tokens) return 'signedOut'
      const pendingChange = Boolean(shown.pendingEmail?.trim())
      const isRevoked = (error: unknown) =>
        isSessionRefusalProof(error) && error.code === SESSION_REFUSAL_CODES.revoked
      /**
       * `proven`: a troca DESTA conta foi aplicada — a sessão foi revogada
       * (`SESSION_REVOKED`) com a página trazendo o 204. Sem a revogação
       * vista, o 204 não prova nada sobre esta conta (a página é pública e o
       * link pode ser de OUTRA conta aberta no mesmo navegador): o fim é o
       * aviso neutro, `email_change_unconfirmed`.
       */
      const endForEmailChange = async (
        proven: boolean,
      ): Promise<'ended' | 'endedUnconfirmed' | 'alive'> => {
        const reason = proven ? 'email_changed' : 'email_change_unconfirmed'
        const cleared = await expireIfStillMine(of, { reason })
        if (cleared) {
          // Outra conta pode ter ocupado a tela no meio: o fim é desta sessão.
          if (userRef.current === shown) {
            resetUiOnly()
            setSessionNotice(
              proven ? PASSWORD_MESSAGES.emailChanged : PASSWORD_MESSAGES.emailChangeUnconfirmed,
            )
          }
          return proven ? 'ended' : 'endedUnconfirmed'
        }
        // Outro escritor já limpou (e anunciou) ou gravou um par novo.
        if (readSession().tokens) return 'alive'
        return proven ? 'ended' : 'endedUnconfirmed'
      }
      /**
       * `/auth/me` no portão; num 401 sem prova, o refresh em `quiet` decide.
       * `'transient'`: sem resposta confiável (rede, timeout, 5xx); `'other'`:
       * qualquer outra coisa (inclusive o refresh aceito), para o `loadProfile`.
       */
      const probe = async (): Promise<User | 'revoked' | 'transient' | 'other'> => {
        try {
          return await fetchGatedProfile()
        } catch (error) {
          if (isRevoked(error)) return 'revoked'
          if (isNoReliableAnswer(error)) return 'transient'
          if (error instanceof ApiError && error.status === 401 && isStillMine(of)) {
            // 401 sem prova (o access token venceu): o refresh diz se a sessão
            // ainda é a atual — em silêncio, sem limpar nem anunciar.
            try {
              await refreshAccessToken(of, undefined, { quiet: true })
            } catch (refreshError) {
              if (isRevoked(refreshError)) return 'revoked'
              if (isNoReliableAnswer(refreshError)) return 'transient'
            }
          }
          return 'other'
        }
      }
      let result = await probe()
      if (pendingChange && result === 'transient') result = await probe()
      if (typeof result === 'object') {
        if (isSameOwner(of) && userRef.current === shown) {
          setUserState(mergeProfile(shown, result))
        }
        return 'alive'
      }
      if (pendingChange && result === 'revoked') {
        return endForEmailChange(Boolean(options.confirmed))
      }
      if (pendingChange && result === 'transient') {
        // Sem resposta, com o 204 na mão: a troca PODE ter sido aplicada (e a
        // tela acabaria "expirada"), mas o link pode ser de outra conta —
        // encerra com o aviso neutro, nunca afirmando o e-mail novo.
        if (options.confirmed) return endForEmailChange(false)
        return readSession().tokens ? 'alive' : 'signedOut'
      }
      await loadProfile(readSession(), shown)
      return userRef.current ? 'alive' : 'signedOut'
    },
    [loadProfile, resetUiOnly, setUserState],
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
        profile = await fetchGatedProfile()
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
            // Recusado aqui: quem recusou já limpou o par e gravou o motivo
            // (revogada ou expirada); sem motivo legível, vale "expirou".
            resetUiOnly()
            setSessionNotice(noticeFor(readEndReason() ?? 'expired', false))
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
    // Fim anunciado (evento do api-client ou `storage` de outra aba) com um
    // aviso: recusa do refresh ("expirou"), troca de senha de outra aba
    // ("a senha já foi alterada"), escrita do próprio usuário que revogou a
    // sessão (PP-180: "seus acessos mudaram", "conta desativada"). Quem
    // encerrou já limpou o par (sob a trava, conferindo o snapshot). Sem
    // sessão na tela (logout nesta aba com requisição em voo, restauração)
    // não há aviso.
    // Com uma troca obrigatória pendente e sem par no storage (a mesma
    // condição do `followOtherTab`), ou com uma entrada em andamento, o evento
    // é de uma requisição VELHA (de antes do "Sair"): a tela da entrada nova
    // fica como está.
    const endWith = (notice: string | null) => () => {
      if (!hasSession() || screenTakenByNewEntry()) return
      resetUiOnly()
      setSessionNotice(notice)
    }
    // Tokens sumidos sem recusa (logout aqui ou em outra aba): fim silencioso
    // — o caso especial, que também limpa o que restar do par.
    const endQuietly = () => {
      if (hasSession() && !screenTakenByNewEntry()) logoutAndReset()
    }
    // OUTRA conta entrando (em outra aba) encerra esta aba com aviso, sem
    // apagar o par dela (ver `followOtherTab`).
    // Cada desfecho de `END_REASON_OUTCOME`: o mesmo handler para o evento
    // do api-client e para o `storage` de outra aba.
    // Um handler por desfecho, num literal checado com `satisfies`: um
    // desfecho novo em `END_REASON_OUTCOME` sem handler aqui quebra o
    // typecheck. O aviso de cada um vem de `NOTICE_BY_OUTCOME`; o logout é a
    // exceção: fim silencioso que também limpa o que restar do par.
    const onEnd = {
      [AUTH_SESSION_EXPIRED_EVENT]: endWith(NOTICE_BY_OUTCOME[AUTH_SESSION_EXPIRED_EVENT]),
      [AUTH_SESSION_PASSWORD_CHANGED_EVENT]: endWith(
        NOTICE_BY_OUTCOME[AUTH_SESSION_PASSWORD_CHANGED_EVENT],
      ),
      [AUTH_SESSION_ACCESS_CHANGED_EVENT]: endWith(
        NOTICE_BY_OUTCOME[AUTH_SESSION_ACCESS_CHANGED_EVENT],
      ),
      [AUTH_SESSION_DEACTIVATED_EVENT]: endWith(NOTICE_BY_OUTCOME[AUTH_SESSION_DEACTIVATED_EVENT]),
      [AUTH_SESSION_EMAIL_CHANGED_EVENT]: endWith(
        NOTICE_BY_OUTCOME[AUTH_SESSION_EMAIL_CHANGED_EVENT],
      ),
      [AUTH_SESSION_EMAIL_CHANGE_UNCONFIRMED_EVENT]: endWith(
        NOTICE_BY_OUTCOME[AUTH_SESSION_EMAIL_CHANGE_UNCONFIRMED_EVENT],
      ),
      [AUTH_SESSION_ACCESS_MAY_HAVE_CHANGED_EVENT]: endWith(
        NOTICE_BY_OUTCOME[AUTH_SESSION_ACCESS_MAY_HAVE_CHANGED_EVENT],
      ),
      [AUTH_SESSION_REVOKED_EVENT]: endWith(NOTICE_BY_OUTCOME[AUTH_SESSION_REVOKED_EVENT]),
      [AUTH_SESSION_ENDED_EVENT]: endQuietly,
    } satisfies Record<EndOutcome, () => void>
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
  }, [resetUiOnly, logoutAndReset, hasSession, screenTakenByNewEntry])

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
      const typed = credentials.email
      loginsInFlight.current.push(typed)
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
          // A tela agora é a da troca: um aviso deixado por uma escrita velha
          // durante este login não sobrevive a ela.
          setSessionNotice(null)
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
        // Um aviso só vive com a tela de login à vista: o que uma escrita
        // velha deixou durante este login não fica para a sessão nova.
        setSessionNotice(null)
        return 'session'
      } catch (error) {
        // `SessionEndedError`: o aviso (ou o silêncio) já foi decidido acima.
        // Um `ApiError` nunca mostra `error.message` cru — `userMessageOf`
        // resolve pelo catálogo (`auth.login`/401 já chega como "E-mail ou
        // senha incorretos"). Qualquer outro `Error` lançado por este fluxo
        // (ex.: "Resposta de autenticação inválida" de `saveNewSession`) já
        // nasce com texto PT-BR seguro para a tela — mostra `error.message`
        // direto. Só o totalmente desconhecido cai no genérico.
        if (!(error instanceof SessionEndedError)) {
          setLoginError(
            error instanceof ApiError
              ? userMessageOf(error)
              : error instanceof Error
                ? error.message
                : 'Falha na autenticação. Verifique suas credenciais.',
          )
        }
        throw error
      } finally {
        loginsInFlight.current.splice(loginsInFlight.current.indexOf(typed), 1)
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
      setSessionNotice(null)
    },
    [pending, saveNewSession, profiledUser, enter, resetUiOnly, setPendingState],
  )

  const cancelPasswordChange = useCallback(() => setPendingState(null), [setPendingState])

  const isSameAsCurrent = useCallback(
    (password: string) => pending !== null && password === pending.currentPassword,
    [pending],
  )

  /**
   * Toda escrita da própria credencial ou da própria conta (troca voluntária,
   * `PATCH /users/{eu}`): sob a trava de credencial, em nome da sessão que
   * estava na tela ao começar. Nenhum refresh corre junto (as requisições que
   * levarem 401 esperam e, depois, acham o par que a escrita deixou), e um
   * 401 da própria escrita renova inline (o `lock` vai ao `apiRequest`).
   * Sessão sumida ou de outra conta ao tomar a trava, refresh recusado ou 401
   * mesmo renovado (o api-client já limpou e anunciou): `SessionEndedError`,
   * com a tela já resetada. Um 401 de domínio não toca o storage.
   */
  const runOwnCredentialWrite = useCallback(
    async <T,>(run: (scope: OwnWriteScope) => Promise<T>): Promise<T> => {
      // A conta da escrita é a da TELA, capturada AGORA, junto com o dono do
      // par, antes de esperar a trava: o par guardado pode já ser de outra
      // conta que entrou em outra aba — antes ou durante a espera — e
      // escrever com ele mexeria na conta errada. Nada sai; outra conta → o
      // login explica (o mesmo aviso do `followOtherTab`); sem sessão →
      // silêncio.
      const owner = readSession()
      const onScreen = userRef.current?.id
      // O e-mail (e o `login`, cópia dele) da conta da escrita, para
      // reconhecer um login em andamento da MESMA conta.
      const ownAccount = userRef.current
        ? { email: userRef.current.email, login: userRef.current.login }
        : null
      // Só a tela da sessão que COMEÇOU a escrita é desta escrita: se, no
      // meio, o usuário saiu e OUTRA entrada ocupou a tela (outra conta na
      // tela, ou uma troca obrigatória pendente), a resposta velha não a
      // reseta nem deixa aviso — o fim fica silencioso. A tela vazia (só o
      // login, depois de "Sair") ainda é desta escrita: o aviso dela vale
      // (ex.: a troca voluntária aceita depois do "Sair" diz que a senha
      // mudou). Um login em andamento de OUTRA conta também ocupa a tela: o
      // aviso velho não aparece ao lado do erro de login dela nem fica para a
      // sessão nova. Login da MESMA conta (ex.: tentou de novo com a senha
      // antiga): o aviso fica — é para ela.
      const endUi = (notice: string | null = null) => {
        const shown = userRef.current
        const otherAccountSigningIn = loginsInFlight.current.some(
          (typed) => !typedNamesAccount(typed, ownAccount),
        )
        if (screenTakenByNewEntry() || (shown && shown.id !== onScreen) || otherAccountSigningIn) {
          return
        }
        resetUiOnly()
        if (notice) setSessionNotice(notice)
      }
      const refuse = (otherAccount: boolean): never => {
        endUi(otherAccount ? PASSWORD_MESSAGES.otherAccountSignedIn : null)
        throw new SessionEndedError()
      }
      if (!onScreen || !owner.tokens) refuse(false)
      if (owner.owner !== onScreen) refuse(true)
      return withAuthLock(async (lock) => {
        if (!lock.session.tokens) refuse(false)
        if (lock.session.owner !== onScreen) refuse(true)
        try {
          return await run({ lock, endUi })
        } catch (error) {
          if (isSessionEndError(error)) {
            endUi()
            throw new SessionEndedError({ cause: error })
          }
          throw error
        }
      })
    },
    [resetUiOnly, screenTakenByNewEntry],
  )

  const changeOwnPassword = useCallback(
    (input: ChangePasswordInput) =>
      // A API revoga os outros refresh tokens da conta (`tokenVersion`); o par
      // devolvido é a sessão que continua valendo aqui.
      runOwnCredentialWrite(async ({ lock, endUi }) => {
        const tokens = await changePasswordApi(input, lock)
        // "Sair" com a troca em voo (o logout limpa sem esperar a trava):
        // gravar agora ressuscitaria a sessão. (Outra sessão gravando no meio
        // só acontece sem Web Locks — risco aceito.)
        if (!isStillMine(lock.session)) {
          // A troca FOI aceita: o login diz que a senha mudou (como na
          // troca obrigatória).
          endUi(PASSWORD_MESSAGES.alreadyChanged)
          throw new SessionEndedError()
        }
        if (!readFreshTokens(tokens)) {
          // Aceita, mas o par devolvido não serve: a sessão antiga foi
          // revogada pela própria troca — login com o aviso, e as outras abas
          // saem com o mesmo motivo (não "expirou").
          await expireIfStillMine(lock.session, { lock, reason: 'password_changed' })
          endUi(PASSWORD_MESSAGES.alreadyChanged)
          throw new PasswordAlreadyChangedError()
        }
        lock.save(tokens)
      }),
    [runOwnCredentialWrite],
  )

  /**
   * A sessão desta conta sobreviveu à escrita própria? Quem decide é o
   * servidor, perguntado com a trava ainda segura:
   * - `/auth/me` 200: `alive`, com o perfil de agora;
   * - 401 com o `code` de uma recusa de `refuseSession` (`SESSION_REVOKED`,
   *   `SESSION_INACTIVE`):
   *   prova — `ended`, sem refresh, com o rótulo de `ownWriteEndReason`;
   * - 401 com outro corpo: o access token pode só ter vencido. UM refresh
   *   (`refreshAccessToken` dentro da trava, `quiet`: não limpa nem anuncia).
   *   Aceito, sonda de novo; recusado, o corpo da recusa rotula o fim
   *   (prova → o rótulo da escrita; outro → `expired`);
   * - rede, timeout, 5xx (na sondagem ou no refresh): `unknown`, nada se
   *   encerra.
   */
  const checkOwnSession = useCallback(
    async (
      lock: AuthLock,
      context: { deactivates: boolean; outcomeLost: boolean },
    ): Promise<OwnSessionState> => {
      const probe = async (): Promise<OwnSessionState | 'expired-token'> => {
        try {
          return { kind: 'alive', profile: await fetchGatedProfile() }
        } catch (error) {
          if (!isSessionUnauthorizedError(error)) return { kind: 'unknown' }
          if (isSessionRefusalProof(error)) {
            return { kind: 'ended', reason: ownWriteEndReason(error, context) }
          }
          return 'expired-token'
        }
      }
      const first = await probe()
      if (first !== 'expired-token') return first
      try {
        // `lock.session` como `sent`: a guarda de dono do refresh vale — se o
        // par mudou de dono (outra aba saiu e entrou como outra conta, sem
        // Web Locks), ele não gasta o refresh token dela nem grava o par dela.
        await refreshAccessToken(lock.session, lock, {
          timeoutMs: PROFILE_GATE_TIMEOUT_MS,
          quiet: true,
        })
      } catch (error) {
        return isRefreshRefusal(error)
          ? { kind: 'ended', reason: ownWriteEndReason(error, context) }
          : { kind: 'unknown' }
      }
      const second = await probe()
      // 401 sem prova de novo, com o par recém-renovado: nada provado — o par
      // novo fica, e a próxima requisição decide.
      return second === 'expired-token' ? { kind: 'unknown' } : second
    },
    [],
  )

  /** A sessão segue: o perfil da tela passa a ser o que o `/auth/me` disse. */
  const applyOwnProfile = useCallback(
    (lock: AuthLock, profile: User) => {
      if (
        !userRef.current ||
        !isSameOwner(lock.session) ||
        lock.session.owner !== userRef.current.id
      ) {
        return
      }
      setUserState(mergeProfile(userRef.current, profile))
      if (profileHasNoActiveMembership(profile)) setNoActiveMembership(true)
    },
    [setUserState],
  )

  /**
   * O par desta conta sumiu do storage ("Sair" ou outra conta entrou, com a
   * escrita ou a sondagem em voo)? Então a tela é resetada aqui e o fim é
   * silencioso: nada de sucesso, erro, releitura, cache nem navegação.
   */
  const ownSessionGone = useCallback(({ lock, endUi }: OwnWriteScope): boolean => {
    if (isSameOwner(lock.session)) return false
    endUi()
    return true
  }, [])

  /**
   * Encerra, sob a trava, a sessão que uma escrita própria revogou — só se o
   * par guardado ainda é o que ESTA trava segura (`lock.session`): ele sai
   * com o motivo e o login diz o que houve. Devolve se encerrou.
   *
   * Um par diferente no storage, mesmo da mesma conta, é de outra aba e fica:
   * esta aba adota a sessão dele (como em `followOtherTab`) e segue. O fluxo
   * comum decide o resto: se ele também estiver revogado, o próximo refresh é
   * recusado ou termina sem refresh, com o aviso neutro de revogada. (Outra
   * conta ou storage vazio já saíram antes, em `ownSessionGone`.) Com Web
   * Locks isto não acontece: as outras abas esperam a trava para gravar.
   */
  const endRevokedOwnSession = useCallback(
    (
      { lock, endUi }: OwnWriteScope,
      reason: OwnSessionEndReason | 'expired',
      notice: string | null = noticeFor(reason, false),
    ): boolean => {
      if (!isStillMine(lock.session)) return false
      lock.clear(reason)
      endUi(notice)
      return true
    },
    [],
  )

  /**
   * O que vem depois da escrita própria, igual com o PATCH aceito ou com a
   * resposta perdida: o par desta conta sumiu? A sondagem diz se a sessão
   * sobreviveu; sumiu no meio dela? Revogada: encerra (só o par desta
   * trava). Viva: aplica o perfil. Devolve se a sessão acabou para a tela.
   * Com o PATCH ACEITO e a sessão só vencida (`expired`, não revogada pela
   * escrita), o aviso diz que a alteração foi salva.
   *
   * Exceção: o PATCH com `active: false` ACEITO (2xx) já prova que a conta
   * está inativa — encerra direto com `deactivated`, sem sondar. Uma sondagem
   * que caísse em rede ou 5xx deixaria a tela seguir como se nada tivesse
   * acontecido, e o login mostraria só "expirou" depois.
   */
  const settleOwnWrite = useCallback(
    async (
      scope: OwnWriteScope,
      context: { deactivates: boolean; outcomeLost: boolean },
    ): Promise<'ended' | 'continues'> => {
      if (ownSessionGone(scope)) return 'ended'
      if (context.deactivates && !context.outcomeLost) {
        return endRevokedOwnSession(scope, 'deactivated') ? 'ended' : 'continues'
      }
      const state = await checkOwnSession(scope.lock, context)
      if (ownSessionGone(scope)) return 'ended'
      if (state.kind === 'ended') {
        const notice =
          !context.outcomeLost && state.reason === 'expired'
            ? PASSWORD_MESSAGES.savedButSessionExpired
            : undefined
        if (endRevokedOwnSession(scope, state.reason, notice)) return 'ended'
      }
      if (state.kind === 'alive') applyOwnProfile(scope.lock, state.profile)
      // Sem resposta da sondagem: segue; a próxima requisição decide pelo
      // caminho de sempre.
      return 'continues'
    },
    [ownSessionGone, checkOwnSession, endRevokedOwnSession, applyOwnProfile],
  )

  const writeOwnAccount = useCallback(
    <T,>(
      write: (lock: AuthLock) => Promise<T>,
      { deactivates }: { deactivates: boolean },
    ): Promise<OwnAccountWriteOutcome<T>> =>
      runOwnCredentialWrite(async (scope) => {
        let result: T
        try {
          result = await write(scope.lock)
        } catch (error) {
          // Fim de sessão (o api-client já limpou e anunciou): o
          // `runOwnCredentialWrite` converte.
          if (isSessionEndError(error)) throw error
          if (ownSessionGone(scope)) throw new SessionEndedError({ cause: error })
          // Resposta perdida (rede, timeout, 5xx, 2xx ilegível): a escrita pode ter valido
          // no servidor e revogado a sessão. Pergunta antes de mostrar erro.
          // Qualquer outra falha (4xx, erro de código) é um erro de verdade.
          if (
            isWriteOutcomeUnknown(error) &&
            (await settleOwnWrite(scope, { deactivates, outcomeLost: true })) === 'ended'
          ) {
            throw new SessionEndedError({ cause: error })
          }
          throw error
        }
        const settled = await settleOwnWrite(scope, { deactivates, outcomeLost: false })
        return { sessionEnded: settled === 'ended', result }
      }),
    [runOwnCredentialWrite, ownSessionGone, settleOwnWrite],
  )

  const dismissRestoreNotice = useCallback(() => {
    setSessionNotice(null)
    setRestoreFailed(false)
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
        isSameAsCurrent,
        changeOwnPassword,
        writeOwnAccount,
        refreshProfile,
        settleSessionAfterEmailConfirm,
        sessionNotice,
        restoreFailed,
        retrySessionRestore,
        dismissRestoreNotice,
        // `logoutAndReset` já limpa o aviso.
        logout: logoutAndReset,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
