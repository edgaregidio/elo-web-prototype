import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'

export interface StatementTransitionErrorMessage {
  title: string
  description: string
}

/**
 * Traduz a recusa de `PATCH /statements/:id` (statements.controller). Uma
 * rota carrega TODAS as transições, então o status sozinho não diz qual
 * movimento foi recusado — é o `code` (e, no 409, a `message` do backend,
 * que nomeia ação e status atual) que carrega isso.
 */
export function describeStatementTransitionError(err: unknown): StatementTransitionErrorMessage {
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
        FORBIDDEN_ESTABLISHMENT: 'Esta fatura pertence a outro estabelecimento.',
      },
      byStatus: {
        // O único 422 SEM código desta rota: REJECT sem motivo.
        422: 'Informe o motivo da rejeição.',
        403: 'Seu usuário não tem permissão para mover esta fatura.',
        404: 'Esta fatura não existe mais. Atualize a página.',
      },
      fallback: 'Não foi possível atualizar o status da fatura. Tente novamente em instantes.',
    }),
  }
}
