import React, { useState } from 'react'
import { requestPasswordResetApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { AuthSubmitButton, FormError } from '../features/auth/components/form'
import { EmailField } from '../features/auth/components/EmailField'
import { emailFieldError } from '../features/auth/components/email-field-rule'
import { usePasswordMutation } from '../features/auth/hooks/use-password-mutation'
import { PASSWORD_RESET_ACCEPTED_FALLBACK, linkValidityText } from '../features/auth/password-reset'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import type { PasswordResetAccepted } from '../features/auth/types/auth.types'

/**
 * Como a falha do pedido aparece. A API responde SEMPRE o mesmo 202, exista a
 * conta ou não (anti-enumeração): nenhum 4xx depende da conta, então nenhum
 * deles vira "link enviado" — em todos, nenhum e-mail saiu e o usuário precisa
 * poder tentar de novo. Rede (`describeApiError`) e 5xx têm frase própria.
 */
const REQUEST_ERRORS = {
  byCode: COMMON_API_ERROR_MESSAGES,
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
  const request = usePasswordMutation(requestPasswordResetApi, {
    onSuccess: (result: PasswordResetAccepted | undefined) =>
      setSent(
        `${result?.message?.trim() || PASSWORD_RESET_ACCEPTED_FALLBACK} ${linkValidityText(result?.expiresInMinutes)}`,
      ),
    onError: (err) => setError(describeApiError(err, REQUEST_ERRORS)),
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fieldError = emailFieldError(email)
    if (fieldError) {
      setError(fieldError)
      return
    }
    setError(null)
    // Só as pontas saem (o campo é `type="text"`, ver `EmailField`).
    request.submit(email.trim())
  }

  return (
    <AuthPageShell
      title="Esqueci minha senha"
      subtitle="Informe o e-mail da sua conta para receber um link de redefinição."
      backToLogin
    >
      {sent ? (
        <div className="flex flex-col gap-4">
          <p
            role="status"
            className="rounded-xl border border-border bg-card p-4 font-semibold text-text-base"
          >
            {sent}
          </p>
          {/* Volta ao formulário com o valor preservado (e-mail não chegou,
              digitou errado). */}
          <AuthSubmitButton type="button" onClick={() => setSent(null)}>
            Enviar de novo
          </AuthSubmitButton>
        </div>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
          <EmailField
            id="forgot-email"
            value={email}
            onChange={(value) => {
              setEmail(value)
              setError(null)
            }}
          />
          <FormError message={error} />
          <AuthSubmitButton pending={request.isPending}>Enviar link</AuthSubmitButton>
        </form>
      )}
    </AuthPageShell>
  )
}
