import React, { useRef, useState } from 'react'
import { Mail } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { requestPasswordResetApi } from '../features/auth/api/auth-api'
import { ApiError } from '../lib/api/api-error'

const NEUTRAL = 'Se o e-mail estiver cadastrado, você receberá um link válido por 30 minutos.'
const NETWORK = 'Sem resposta do servidor. Verifique sua conexão e tente novamente.'
const SERVER = 'O servidor não conseguiu processar o pedido agora. Tente novamente em instantes.'

/**
 * 4xx em que a API NÃO processou o pedido (nenhum e-mail sai), não importa a
 * conta: mostrar a mensagem neutra aqui seria dizer "link enviado" sem envio
 * e tirar o formulário de quem precisa tentar de novo. Não revela nada — vale
 * igual para qualquer e-mail.
 */
const NOT_PROCESSED: Partial<Record<number, string>> = {
  408: 'O pedido não foi processado. Tente novamente.',
  429: 'Muitos pedidos seguidos. Aguarde alguns minutos e tente novamente.',
}

/**
 * Pedido de redefinição (PP-45 parte 2 / PP-40). Nunca revela se a conta
 * existe: 202 e os 4xx que dependem da conta mostram a mesma mensagem. Falha
 * de rede/servidor e os 4xx de pedido não processado (`NOT_PROCESSED`) são
 * diferentes, porque aí nenhum e-mail saiu e o usuário precisa tentar de novo.
 */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Guarda síncrona: o `isPending` só chega no próximo render (o TanStack
  // notifica em lote), e dois submits no mesmo tick não podem esperar por ele.
  const inFlight = useRef(false)

  const request = useMutation({
    mutationFn: requestPasswordResetApi,
    onSuccess: () => setSent(true),
    onError: (err) => {
      const status = err instanceof ApiError ? err.status : undefined
      const notProcessed = status !== undefined ? NOT_PROCESSED[status] : undefined
      if (notProcessed) {
        setError(notProcessed)
      } else if (err instanceof ApiError && err.isServerError) {
        setError(SERVER)
      } else if (err instanceof ApiError && !err.isNetworkError) {
        setSent(true)
      } else {
        setError(NETWORK)
      }
    },
    onSettled: () => {
      inFlight.current = false
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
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
