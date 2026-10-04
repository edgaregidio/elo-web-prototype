import React, { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { requestPasswordResetApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { LoginField } from '../features/auth/components/LoginField'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import {
  PASSWORD_RESET_ACCEPTED_FALLBACK,
  PASSWORD_RESET_TTL_TEXT,
} from '../features/auth/password-reset'
import { describeApiError } from '../lib/api/describe-api-error'

/**
 * Como a falha do pedido aparece. A API responde SEMPRE o mesmo 202, exista a
 * conta ou não (anti-enumeração): nenhum 4xx depende da conta, então nenhum
 * deles vira "link enviado" — em todos, nenhum e-mail saiu e o usuário precisa
 * poder tentar de novo. Rede (`describeApiError`) e 5xx têm frase própria.
 */
const REQUEST_ERRORS = {
  byStatus: {
    408: 'O pedido não foi processado. Tente novamente.',
    429: 'Muitos pedidos seguidos. Aguarde alguns minutos e tente novamente.',
  },
  serverError: 'O servidor não conseguiu processar o pedido agora. Tente novamente em instantes.',
  fallback: 'Não foi possível enviar o pedido. Confira o e-mail digitado e tente novamente.',
}

/**
 * Pedido de redefinição (PP-45 parte 2 / PP-40). Nunca revela se a conta
 * existe: só o 2xx — sempre o mesmo, para qualquer e-mail — mostra a mensagem
 * neutra. Qualquer falha mantém o formulário com o motivo.
 */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  // A mensagem neutra da resposta 202 (a da API, quando vier).
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lock = useSubmitLock()

  const request = useMutation({
    mutationFn: requestPasswordResetApi,
    // Offline, o pedido não fica pausado em silêncio: sai e a falha aparece.
    networkMode: 'always',
    onSuccess: (result) => setSent(result?.message?.trim() || PASSWORD_RESET_ACCEPTED_FALLBACK),
    onError: (err) => {
      setError(describeApiError(err, REQUEST_ERRORS))
    },
    onSettled: lock.release,
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!lock.acquire()) return
    setError(null)
    request.mutate(email)
  }

  return (
    <AuthPageShell
      title="Esqueci minha senha"
      subtitle="Informe seu e-mail ou login para receber um link de redefinição."
      backToLogin
    >
      {sent ? (
        <p
          role="status"
          className="rounded-xl border border-border bg-card p-4 font-semibold text-text-base"
        >
          {sent} O link vale por {PASSWORD_RESET_TTL_TEXT}.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <LoginField id="forgot-email" value={email} onChange={setEmail} />
          {error && (
            <p role="alert" className="text-sm font-semibold text-red-500">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={request.isPending}
            className="w-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg"
          >
            Enviar link
          </button>
        </form>
      )}
    </AuthPageShell>
  )
}
