import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { MailWarning, X } from 'lucide-react'
import { requestEmailVerificationApi } from '../api/auth-api'
import { useAuth } from '../context/use-auth'
import {
  RATE_LIMIT_FALLBACK_SECONDS,
  RESEND_COOLDOWN_SECONDS,
  dismissEmailBanner,
  isEmailBannerDismissed,
} from '../email-verification'
import { ApiError } from '../../../lib/api/api-error'
import { isSessionEndError } from '../../../lib/api/api-client'
import { formatWait } from '../../../lib/errors/exportRateLimit'
import { normalizeError, notifyApiError } from '../../../lib/errors'

export const EMAIL_NOT_VERIFIED_TEXT =
  'Seu e-mail ainda não foi validado. Valide para receber avisos da sua conta e conseguir redefinir a senha.'

/**
 * Sem e-mail na conta não há o que validar nem para onde mandar o link. Na Web
 * de hoje só um administrador edita o e-mail de uma conta (nem `/conta` nem a
 * edição da própria conta trocam um e-mail já cadastrado): o texto manda pedir
 * a ele, sem botão.
 */
export const EMAIL_MISSING_TEXT =
  'Sua conta não tem e-mail cadastrado. Peça a um administrador para cadastrar o seu e-mail — ele é usado para receber avisos da sua conta e para redefinir a senha.'

/** Não revalidar o perfil mais de uma vez nesse intervalo ao voltar para a aba. */
const FOCUS_REFRESH_INTERVAL_MS = 30_000

type Feedback = { kind: 'sent'; text: string } | { kind: 'error'; text: string } | null

function sentText(email: string, expiresInHours: unknown): string {
  const validity =
    typeof expiresInHours === 'number' && Number.isInteger(expiresInHours) && expiresInHours > 0
      ? ` O link vale por ${expiresInHours} ${expiresInHours === 1 ? 'hora' : 'horas'}.`
      : ''
  return `Link enviado para ${email}.${validity}`
}

/**
 * PP-248 — aviso persistente de e-mail não validado, no topo de toda tela
 * autenticada (vive no `DefaultLayout`).
 *
 * Aparece só com `emailVerified === false` vindo do `/auth/me`: o usuário lido
 * do token não tem o campo, e "ainda não sabemos" não é "não validado" — sem
 * isso o aviso piscaria a cada entrada.
 *
 * Fechar esconde só até a próxima sessão (`dismissEmailBanner`). Validar em
 * outra aba: ao voltar para esta, o perfil é relido e o aviso some.
 */
export function EmailVerificationBanner() {
  const { user, refreshProfile } = useAuth()
  const userId = user?.id ?? null
  const unverified = user?.emailVerified === false
  const email = user?.email?.trim() || null

  const [dismissedFor, setDismissedFor] = useState<string | null>(() =>
    userId && isEmailBannerDismissed(userId) ? userId : null,
  )
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null)

  // O botão volta sozinho quando a espera acaba.
  useEffect(() => {
    if (cooldownUntil === null) return
    const remaining = Math.max(0, cooldownUntil - Date.now())
    const timer = window.setTimeout(() => setCooldownUntil(null), remaining)
    return () => window.clearTimeout(timer)
  }, [cooldownUntil])

  // Validou em outra aba (o link do e-mail abre uma nova): ao voltar para esta,
  // relê o perfil — no máximo uma vez a cada `FOCUS_REFRESH_INTERVAL_MS`.
  const lastFocusRefresh = useRef(0)
  useEffect(() => {
    if (!unverified) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastFocusRefresh.current < FOCUS_REFRESH_INTERVAL_MS) return
      lastFocusRefresh.current = now
      void refreshProfile()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [unverified, refreshProfile])

  const resend = useMutation({
    mutationFn: requestEmailVerificationApi,
    // Trata o próprio erro (texto no aviso, ou o toast de `notifyApiError`):
    // sem a flag, o default do `MutationCache` mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    onSuccess: (accepted) => {
      setFeedback({
        kind: 'sent',
        text: sentText(email ?? 'o seu e-mail', accepted?.expiresInHours),
      })
      setCooldownUntil(Date.now() + RESEND_COOLDOWN_SECONDS * 1000)
    },
    onError: (error) => {
      // A sessão acabou no meio do pedido: o api-client já encerrou e o login
      // diz o que houve — nada a mostrar aqui.
      if (isSessionEndError(error)) return
      if (error instanceof ApiError) {
        if (error.status === 429) {
          const seconds = error.retryAfterSeconds ?? RATE_LIMIT_FALLBACK_SECONDS
          setCooldownUntil(Date.now() + seconds * 1000)
          setFeedback({
            kind: 'error',
            text:
              error.retryAfterSeconds === undefined
                ? normalizeError(error).message
                : `Você já pediu muitos links de validação na última hora. Aguarde ${formatWait(seconds)} e tente de novo.`,
          })
          return
        }
        // O servidor sabe mais que a tela: já validado (409) ou sem e-mail
        // (422). Relê o perfil — o aviso some, ou vira o pedido de cadastro.
        if (
          error.code === 'EMAIL_ALREADY_VERIFIED' ||
          error.code === 'EMAIL_VERIFICATION_NO_EMAIL'
        ) {
          setFeedback({ kind: 'error', text: normalizeError(error).message })
          void refreshProfile()
          return
        }
      }
      setFeedback(null)
      notifyApiError('Enviar link de validação', error)
    },
  })

  if (!user || !unverified || dismissedFor === user.id) return null

  const coolingDown = cooldownUntil !== null

  return (
    <div
      role="region"
      aria-label="Aviso de e-mail não validado"
      className="border-b border-amber-300/60 bg-amber-50 px-6 py-3 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100 md:px-10"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2">
        <MailWarning size={20} aria-hidden="true" className="shrink-0" />
        <p className="min-w-0 flex-1 text-sm font-semibold">
          {email ? EMAIL_NOT_VERIFIED_TEXT : EMAIL_MISSING_TEXT}
        </p>
        {email && (
          <button
            type="button"
            onClick={() => {
              setFeedback(null)
              resend.mutate()
            }}
            disabled={resend.isPending || coolingDown}
            className="cursor-pointer rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {resend.isPending ? 'Enviando...' : 'Enviar link de validação'}
          </button>
        )}
        <button
          type="button"
          aria-label="Fechar aviso de e-mail não validado"
          title="Fechar até a próxima sessão"
          onClick={() => {
            dismissEmailBanner(user.id)
            setDismissedFor(user.id)
          }}
          className="cursor-pointer rounded-lg p-1 hover:bg-amber-200/60 dark:hover:bg-amber-800/40"
        >
          <X size={16} aria-hidden="true" />
        </button>
        {feedback && (
          <p
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className="basis-full text-sm font-medium"
          >
            {feedback.text}
          </p>
        )}
      </div>
    </div>
  )
}
