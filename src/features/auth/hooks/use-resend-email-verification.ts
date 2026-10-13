import { useSyncExternalStore } from 'react'
import { useMutation } from '@tanstack/react-query'
import { requestEmailVerificationApi } from '../api/auth-api'
import { useAuth } from '../context/use-auth'
import { RATE_LIMIT_FALLBACK_SECONDS, RESEND_COOLDOWN_SECONDS } from '../email-verification'
import { ApiError } from '../../../lib/api/api-error'
import { isSessionEndError } from '../../../lib/api/api-client'
import { normalizeError, notifyApiError } from '../../../lib/errors'
import {
  patchState,
  readState,
  resendGeneration,
  subscribe,
  type ResendFeedback,
  type StoredResendFeedback,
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

/**
 * O retorno guardado, só se o pedido foi para o destino ATUAL: trocado o
 * destino (troca pendente nova, retirada ou confirmada), o retorno velho não
 * fala mais do endereço da tela.
 */
function visibleFeedback(feedback: StoredResendFeedback, target: string | null): ResendFeedback {
  if (!feedback || feedback.target !== target) return null
  return { kind: feedback.kind, text: feedback.text }
}

/**
 * O fim da espera como horário (`HH:MM`, arredondado para o minuto de cima):
 * ao contrário de "N minutos", não envelhece — o store só avisa a tela quando
 * a espera acaba, e um "Aguarde 40 minutos" ficaria parado a espera inteira.
 */
export function waitUntilText(cooldownUntil: number): string {
  return `Aguarde até ${clockAt(cooldownUntil)} para pedir outro link.`
}

/** `HH:MM` do instante, arredondado para o minuto de cima (ver `waitUntilText`). */
function clockAt(instant: number): string {
  const minute = 60_000
  const until = new Date(Math.ceil(instant / minute) * minute)
  return until.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

/**
 * Na espera entre pedidos (até 40 min depois de um 429), sem retorno visível
 * — outra sessão, ou o destino mudou —, o botão desligado precisa de uma
 * explicação: até quando.
 */
function waitFeedback(cooldownUntil: number | null): ResendFeedback {
  if (cooldownUntil === null) return null
  return { kind: 'wait', text: waitUntilText(cooldownUntil) }
}

/** O retorno do último pedido desta conta, para mostrar fora do botão. */
export function useResendEmailVerificationFeedback(): ResendFeedback {
  const { user } = useAuth()
  const key = user?.id ?? ''
  const state = useSyncExternalStore(subscribe, () => readState(key))
  return (
    visibleFeedback(state.feedback, emailVerificationTarget(user)) ??
    waitFeedback(state.cooldownUntil)
  )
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
  // A variável é o destino NA HORA do pedido (o retorno fica marcado com ele)
  // e a geração da sessão (`resendGeneration`): a resposta que chega depois
  // de um "Sair" não escreve retorno — nem toast — na sessão seguinte.
  const mutation = useMutation({
    mutationFn: (_request: { to: string | null; generation: number }) =>
      requestEmailVerificationApi(),
    // Trata o próprio erro (texto no aviso, ou o toast de `notifyApiError`):
    // sem a flag, o default do `MutationCache` mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    onMutate: () => {
      patchState(key, { pending: true, feedback: null })
    },
    onSettled: () => {
      patchState(key, { pending: false })
    },
    onSuccess: (accepted, { to: requestedTo, generation }) => {
      // O link SAIU, e cada pedido novo invalida o anterior: a espera vale
      // mesmo depois de um "Sair" (como a do 429) — só o texto é da sessão
      // que acabou.
      if (generation !== resendGeneration()) {
        patchState(key, { cooldownUntil: Date.now() + RESEND_COOLDOWN_SECONDS * 1000 })
        return
      }
      patchState(key, {
        feedback: {
          kind: 'sent',
          text: sentText(requestedTo ?? 'o seu e-mail', accepted?.expiresInHours),
          target: requestedTo,
        },
        cooldownUntil: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
      })
    },
    onError: (error, { to: requestedTo, generation }) => {
      // A sessão acabou no meio do pedido: o api-client já encerrou e o login
      // diz o que houve — nada a mostrar aqui.
      if (isSessionEndError(error)) return
      const stale = generation !== resendGeneration()
      if (error instanceof ApiError) {
        if (error.status === 429) {
          const seconds = error.retryAfterSeconds ?? RATE_LIMIT_FALLBACK_SECONDS
          const cooldownUntil = Date.now() + seconds * 1000
          // A cota é da conta, não da sessão: a espera vale mesmo depois de
          // um "Sair" — só o texto é da sessão que acabou.
          if (stale) {
            patchState(key, { cooldownUntil })
            return
          }
          patchState(key, {
            cooldownUntil,
            feedback: {
              kind: 'error',
              target: requestedTo,
              text:
                error.retryAfterSeconds === undefined
                  ? normalizeError(error).message
                  : // O horário, não "N minutos": este texto fica na tela a
                    // espera inteira e o store não o renderiza de novo.
                    `Você já pediu muitos links de validação na última hora. Aguarde até ${clockAt(cooldownUntil)} e tente de novo.`,
            },
          })
          return
        }
        // O servidor sabe mais que a tela: já validado (409) ou sem e-mail
        // (422). Relê o perfil — o aviso some, ou vira o pedido de cadastro.
        if (stale) return
        if (
          error.code === 'EMAIL_ALREADY_VERIFIED' ||
          error.code === 'EMAIL_VERIFICATION_NO_EMAIL'
        ) {
          patchState(key, {
            feedback: { kind: 'error', text: normalizeError(error).message, target: requestedTo },
          })
          void refreshProfile()
          return
        }
      }
      if (stale) return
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
      mutate({ to: target, generation: resendGeneration() })
    },
    isPending: busy,
    coolingDown: state.cooldownUntil !== null,
    feedback: visibleFeedback(state.feedback, target) ?? waitFeedback(state.cooldownUntil),
  }
}
