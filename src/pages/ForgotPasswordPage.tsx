import React, { useState } from 'react'
import { Mail } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { requestPasswordResetApi } from '../features/auth/api/auth-api'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import { ApiError } from '../lib/api/api-error'
import { describeApiError } from '../lib/api/describe-api-error'

const NEUTRAL = 'Se o e-mail estiver cadastrado, você receberá um link válido por 30 minutos.'
const SERVER = 'O servidor não conseguiu processar o pedido agora. Tente novamente em instantes.'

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
  fallback: 'Não foi possível enviar o pedido. Confira o e-mail digitado e tente novamente.',
}

/**
 * Pedido de redefinição (PP-45 parte 2 / PP-40). Nunca revela se a conta
 * existe: só o 2xx — sempre o mesmo, para qualquer e-mail — mostra a mensagem
 * neutra. Qualquer falha mantém o formulário com o motivo.
 */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lock = useSubmitLock()

  const request = useMutation({
    mutationFn: requestPasswordResetApi,
    onSuccess: () => setSent(true),
    onError: (err) => {
      setError(
        err instanceof ApiError && err.isServerError
          ? SERVER
          : describeApiError(err, REQUEST_ERRORS),
      )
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
    <div className="min-h-screen w-full flex items-center justify-center bg-page p-8">
      <div className="w-full max-w-[400px] flex flex-col gap-8">
        <header>
          <h1 className="text-4xl font-bold tracking-tighter text-text-base mb-2">
            Esqueci minha senha
          </h1>
          <p className="text-text-muted font-medium">
            Informe seu e-mail para receber um link de redefinição.
          </p>
        </header>
        {sent ? (
          <p
            role="status"
            className="rounded-xl border border-border bg-card p-4 font-semibold text-text-base"
          >
            {NEUTRAL}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <label
              htmlFor="forgot-email"
              className="text-[11px] font-bold uppercase tracking-[3px] text-primary"
            >
              E-mail
            </label>
            <div className="flex items-center border-b-2 border-border focus-within:border-primary pb-4 -mt-4">
              <Mail size={20} className="text-text-muted mr-4" />
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full text-lg outline-none bg-transparent text-text-base font-semibold"
              />
            </div>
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
        <Link
          to="/login"
          className="self-center text-sm font-bold text-text-muted hover:text-primary"
        >
          Voltar ao login
        </Link>
      </div>
    </div>
  )
}
