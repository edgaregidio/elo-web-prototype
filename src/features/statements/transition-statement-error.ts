import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import { STATEMENT_REJECTION_REASON_MAX_LENGTH } from './rejection-reason'
import type { StatementTransitionAction } from './types/statement.types'

export interface StatementTransitionErrorMessage {
  title: string
  description: string
}

/**
 * Traduz a recusa de `PATCH /statements/:id` (statements.controller). Uma
 * rota carrega TODAS as transições, então o status sozinho não diz qual
 * movimento foi recusado — é o `code` (e, no 409, a `message` do backend,
 * que nomeia ação e status atual) que carrega isso.
 *
 * `action` entra pelo 400 (PP-471): na rejeição, o único campo livre do corpo é
 * o motivo, e o 400 sem código é ele passando do limite. Pela tela isso não
 * acontece (o campo já limita); o ramo é a defesa contra divergência — o limite
 * da API mudar sem a Web acompanhar, ou o valor chegar ao estado por fora do
 * campo. Nas outras ações um 400 não tem o que o operador corrigir e cai no
 * fallback.
 */
export function describeStatementTransitionError(
  err: unknown,
  action?: StatementTransitionAction,
): StatementTransitionErrorMessage {
  if (err instanceof ApiError && err.code === 'STATEMENT_ILLEGAL_TRANSITION') {
    return {
      title: 'Movimento não permitido',
      description: err.serverMessage
        ? `O status atual da fatura não permite esta ação (${err.serverMessage}). Atualize a página.`
        : 'O status atual da fatura não permite esta ação. Atualize a página e tente de novo.',
    }
  }

  return {
    title: 'Erro ao atualizar status da fatura',
    description: describeApiError(err, {
      byCode: {
        ...COMMON_API_ERROR_MESSAGES,
        STATEMENT_ATTACHMENT_REQUIRED:
          'A fatura só pode ser submetida depois que a nota fiscal for anexada.',
        // 422 COM código (ADR-0026): sem ele, cairia no 422 do `byStatus`,
        // que é a frase da rejeição sem motivo (PP-371). O texto é o canônico
        // de `sharedMessages`, o mesmo do lote — um lugar só para mudá-lo.
        STATEMENT_BILLED_TO_UNDEFINED: API_CODE_MESSAGES.STATEMENT_BILLED_TO_UNDEFINED,
        FORBIDDEN_ESTABLISHMENT: 'Esta fatura pertence a outro estabelecimento.',
      },
      byStatus: {
        ...(action === 'REJECT'
          ? {
              400: `O motivo da rejeição não foi aceito. Use no máximo ${STATEMENT_REJECTION_REASON_MAX_LENGTH} caracteres e tente de novo.`,
            }
          : {}),
        // O único 422 SEM código desta rota: REJECT sem motivo.
        422: 'Informe o motivo da rejeição.',
        403: 'Seu usuário não tem permissão para mover esta fatura.',
        404: 'Esta fatura não existe mais. Atualize a página.',
      },
      fallback: 'Não foi possível atualizar o status da fatura. Tente novamente em instantes.',
    }),
  }
}
