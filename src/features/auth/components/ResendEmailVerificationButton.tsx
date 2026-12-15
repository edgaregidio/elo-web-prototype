import {
  useResendEmailVerification,
  useResendEmailVerificationFeedback,
} from '../hooks/use-resend-email-verification'

/**
 * PP-248/PP-250 — "Enviar link de validação": o botão do aviso do topo e o de
 * `/conta` (ao lado da troca de e-mail pendente). O pedido, a espera e o
 * retorno são os mesmos e COMPARTILHADOS (`useResendEmailVerification`): com os
 * dois na tela, clicar em um desliga o outro e os dois mostram o mesmo "Link
 * enviado para …". O link vai para o endereço pendente, quando houver.
 *
 * `feedback`: `'below'` (padrão) mostra o retorno embaixo do botão;
 * `'none'` deixa para a tela pôr `ResendEmailVerificationFeedback` onde quiser
 * (o aviso do topo o põe numa linha inteira, depois do "Fechar").
 */
export function ResendEmailVerificationButton({
  feedback: feedbackPlacement = 'below',
}: {
  feedback?: 'below' | 'none'
}) {
  const { resend, isPending, coolingDown } = useResendEmailVerification()
  const button = (
    <button
      type="button"
      onClick={resend}
      disabled={isPending || coolingDown}
      className="cursor-pointer rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-45"
    >
      {isPending ? 'Enviando...' : 'Enviar link de validação'}
    </button>
  )
  if (feedbackPlacement === 'none') return button
  return (
    <div className="flex flex-col items-start gap-2">
      {button}
      <ResendEmailVerificationFeedback className="text-sm font-medium text-text-base" />
    </div>
  )
}

/** O retorno do último "Enviar link de validação" desta conta (ou nada). */
export function ResendEmailVerificationFeedback({ className }: { className?: string }) {
  const feedback = useResendEmailVerificationFeedback()
  if (!feedback) return null
  return (
    <p role={feedback.kind === 'error' ? 'alert' : 'status'} className={className}>
      {feedback.text}
    </p>
  )
}
