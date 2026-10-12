import { useResendEmailVerification } from '../hooks/use-resend-email-verification'

/**
 * PP-250 — "Enviar link de validação" fora do aviso do topo: em `/conta`, ao
 * lado da troca de e-mail pendente. O mesmo pedido, a mesma espera e o mesmo
 * retorno do aviso do topo (`useResendEmailVerification`); o link vai para o
 * endereço novo.
 */
export function ResendEmailVerificationButton() {
  const { resend, isPending, coolingDown, feedback } = useResendEmailVerification()
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={resend}
        disabled={isPending || coolingDown}
        className="cursor-pointer rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? 'Enviando...' : 'Enviar link de validação'}
      </button>
      {feedback && (
        <p
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className="text-sm font-medium text-text-base"
        >
          {feedback.text}
        </p>
      )}
    </div>
  )
}
