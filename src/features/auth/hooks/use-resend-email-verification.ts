import { useSyncExternalStore } from 'react'
import { useMutation } from '@tanstack/react-query'
import { requestEmailVerificationApi } from '../api/auth-api'
import { useAuth } from '../context/use-auth'
import { RATE_LIMIT_FALLBACK_SECONDS, RESEND_COOLDOWN_SECONDS } from '../email-verification'
import { ApiError } from '../../../lib/api/api-error'
import { isSessionEndError } from '../../../lib/api/api-client'
import { formatWait } from '../../../lib/errors/exportRateLimit'
import { normalizeError, notifyApiError } from '../../../lib/errors'
import {
  patchState,
  readState,
  subscribe,
  type ResendFeedback,
} from './resend-email-verification-store'

export type { ResendFeedback }

function sentText(email: string, expiresInHours: unknown): string {
  const validity =
    typeof expiresInHours === 'number' && Number.isInteger(expiresInHours) && expiresInHours > 0
      ? ` O link vale por ${expiresInHours} ${expiresInHours === 1 ? 'hora' : 'horas'}.`
      : ''
  return `Link enviado para ${email}.${validity}`
}

/**
 * O endereço para onde `POST /auth/email-verification` manda o link: o
 * PENDENTE quando há uma troca de e-mail esperando confirmação (PP-250 — a API
 * manda para ele e nem olha se o atual já está validado), senão o atual.
 */
export function emailVerificationTarget(
  user: { email?: string | null; pendingEmail?: string | null } | null | undefined,
): string | null {
  return user?.pendingEmail?.trim() || user?.email?.trim() || null
}

/** O retorno do último pedido desta conta, para mostrar fora do botão. */
export function useResendEmailVerificationFeedback(): ResendFeedback {
  const { user } = useAuth()
  const key = user?.id ?? ''
  return useSyncExternalStore(subscribe, () => readState(key)).feedback
}

/**
 * PP-248/PP-250 — "Enviar link de validação": o pedido, a espera entre
 * pedidos e o retorno (texto). Usado pelo aviso do topo do painel e pelo aviso
 * de troca pendente em `/conta` — o mesmo estado nos dois (ver `ResendState`).
 */
export function useResendEmailVerification() {
  const { user, refreshProfile } = useAuth()
  const key = user?.id ?? ''
  const target = emailVerificationTarget(user)
  const state = useSyncExternalStore(subscribe, () => readState(key))

  // As opções do `useMutation` ficam na própria mutation: o resultado chega
  // ao store mesmo que o botão que pediu tenha desmontado no meio.
  const mutation = useMutation({
    mutationFn: requestEmailVerificationApi,
    // Trata o próprio erro (texto no aviso, ou o toast de `notifyApiError`):
    // sem a flag, o default do `MutationCache` mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    onMutate: () => {
      patchState(key, { pending: true, feedback: null })
    },
    onSettled: () => {
      patchState(key, { pending: false })
    },
    onSuccess: (accepted) => {
      patchState(key, {
        feedback: {
          kind: 'sent',
          text: sentText(target ?? 'o seu e-mail', accepted?.expiresInHours),
        },
        cooldownUntil: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
      })
    },
    onError: (error) => {
      // A sessão acabou no meio do pedido: o api-client já encerrou e o login
      // diz o que houve — nada a mostrar aqui.
      if (isSessionEndError(error)) return
      if (error instanceof ApiError) {
        if (error.status === 429) {
          const seconds = error.retryAfterSeconds ?? RATE_LIMIT_FALLBACK_SECONDS
          patchState(key, {
            cooldownUntil: Date.now() + seconds * 1000,
            feedback: {
              kind: 'error',
              text:
                error.retryAfterSeconds === undefined
                  ? normalizeError(error).message
                  : `Você já pediu muitos links de validação na última hora. Aguarde ${formatWait(seconds)} e tente de novo.`,
            },
          })
          return
        }
        // O servidor sabe mais que a tela: já validado (409) ou sem e-mail
        // (422). Relê o perfil — o aviso some, ou vira o pedido de cadastro.
        if (
          error.code === 'EMAIL_ALREADY_VERIFIED' ||
          error.code === 'EMAIL_VERIFICATION_NO_EMAIL'
        ) {
          patchState(key, { feedback: { kind: 'error', text: normalizeError(error).message } })
          void refreshProfile()
          return
        }
      }
      patchState(key, { feedback: null })
      notifyApiError('Enviar link de validação', error)
    },
  })

  const { mutate } = mutation
  const busy = state.pending || mutation.isPending
  return {
    resend: () => {
      // Outro botão desta conta já pediu (ou está na espera): nada de um
      // segundo link.
      if (readState(key).pending || readState(key).cooldownUntil !== null) return
      mutate()
    },
    isPending: busy,
    coolingDown: state.cooldownUntil !== null,
    feedback: state.feedback,
  }
}
