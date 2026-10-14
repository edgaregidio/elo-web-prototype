import type { ReactNode } from 'react'
import { Clock } from 'lucide-react'
import { PENDING_LINK_ON_REACTIVATION } from '../user-errors'

/**
 * PP-250 — a troca de e-mail pedida para a conta e ainda não confirmada, ao
 * lado do campo "E-mail" nas telas de usuário (GAV e parceiro) e em `/conta`.
 * O e-mail atual continua sendo o de entrar até o endereço novo confirmar
 * pelo link enviado a ele. Nada sem troca pendente. `action`: o que a tela
 * oferece junto (em `/conta`, o reenvio do link para o endereço novo).
 */
export function PendingEmailNotice({
  pendingEmail,
  self = false,
  hasCurrentEmail = true,
  inactive = false,
  action,
}: {
  pendingEmail: string | null | undefined
  /** A própria pessoa (`/conta`): o texto fala com ela. */
  self?: boolean
  /**
   * A conta já tem um e-mail (o de entrar até a confirmação). Sem ele (conta
   * legada), o endereço pendente é o PRIMEIRO: nada de "o e-mail atual
   * continua valendo".
   */
  hasCurrentEmail?: boolean
  /**
   * A conta está desativada: a entrega descarta os links dela, e o de
   * confirmação só sai na reativação — o texto não pode dizer que já saiu.
   */
  inactive?: boolean
  action?: ReactNode
}) {
  const pending = pendingEmail?.trim()
  if (!pending) return null
  return (
    <div
      data-testid="pending-email-notice"
      className="flex flex-col gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm"
    >
      <p className="flex flex-wrap items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
        <Clock size={14} aria-hidden="true" />
        Aguardando confirmação: <span className="break-all">{pending}</span>
      </p>
      <p className="font-medium text-text-muted">
        {inactive
          ? `${PENDING_LINK_ON_REACTIVATION} ${
              hasCurrentEmail
                ? 'Até ele ser confirmado, o e-mail atual continua valendo para entrar.'
                : 'Até ele ser confirmado, a conta segue sem e-mail cadastrado.'
            }`
          : !hasCurrentEmail
            ? self
              ? 'Enviamos um link de confirmação para esse endereço. Abra o link para concluir o cadastro do seu acesso.'
              : 'Enviamos um link de confirmação para esse endereço. Até ele ser confirmado, a conta segue sem e-mail cadastrado.'
            : self
              ? 'Enviamos um link de confirmação para o endereço novo. Até você abrir esse link, o e-mail atual continua valendo para entrar.'
              : 'Enviamos um link de confirmação para o endereço novo. Até ele ser confirmado, o e-mail atual continua valendo para entrar.'}
      </p>
      {action}
    </div>
  )
}
