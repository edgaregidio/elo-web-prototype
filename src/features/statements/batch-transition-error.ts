import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import { STATEMENT_REJECTION_REASON_MAX_LENGTH } from './rejection-reason'
import type { BatchStatementAction, BatchTransitionItem } from './types/statement.types'

/**
 * A recusa de UM item do lote, em texto que o operador lê.
 *
 * Ramifica em `code` e em `status`, nunca na `message` do servidor — ela é
 * prosa em inglês, escrita para quem depura, e muda sem aviso. O texto do
 * backend é ignorado de propósito.
 *
 * O caso que dá o tom é o 409: o extrato mudou de status entre a lista carregar
 * e o lote sair, quase sempre porque outra pessoa o moveu. "Transição ilegal"
 * descreve o mecanismo; o que o operador precisa saber é que alguém chegou
 * antes e que a tela está velha.
 *
 * `scope: 'single'` é o pedido que só levou ESTE extrato (o menu de uma linha,
 * PP-324): ali não existem "os demais", e o texto do 500 não pode prometê-los.
 *
 * `scope: 'page'` é o mesmo pedido de um extrato só, mas feito DA PÁGINA do
 * extrato (PP-104 AC7): não há lista carregada que tenha ficado velha, e a
 * página já se atualiza sozinha depois da recusa — o 409 fala do extrato.
 */
export function describeBatchItemFailure(
  item: BatchTransitionItem,
  scope: 'batch' | 'single' | 'page' = 'batch',
): string {
  if (item.code === 'STATEMENT_ILLEGAL_TRANSITION') {
    if (scope === 'page') {
      return 'O status deste extrato mudou — outra pessoa agiu antes. A página foi atualizada; confira e tente de novo.'
    }
    return 'O status mudou desde que a lista foi carregada — outra pessoa moveu este extrato. Atualize e tente de novo.'
  }
  if (item.code === 'STATEMENT_ATTACHMENT_REQUIRED') {
    return 'Falta a nota fiscal neste extrato.'
  }
  if (item.code === 'STATEMENT_BILLED_TO_UNDEFINED') {
    return API_CODE_MESSAGES.STATEMENT_BILLED_TO_UNDEFINED
  }
  switch (item.status) {
    case 404:
      return 'Este extrato não está mais disponível para o seu acesso.'
    case 403:
      return 'Seu perfil não pode mover este extrato.'
    case 422:
      return 'Este extrato não atende a uma condição da ação.'
    case 500:
      return scope !== 'batch'
        ? 'Falha inesperada ao mover este extrato.'
        : 'Falha inesperada neste extrato. Os demais não foram afetados.'
    default:
      return 'Não foi possível mover este extrato.'
  }
}

export interface BatchRequestRefusal {
  title: string
  description: string
  /** `true` quando o motivo é a senha — a tela mantém a aprovação aberta. */
  password: boolean
}

/**
 * A recusa da REQUISIÇÃO inteira — aquela em que nenhum extrato foi tocado.
 *
 * Separada da recusa por item porque a tela reage de forma oposta a cada uma:
 * um item recusado é resultado a apresentar (a ação aconteceu, parcialmente);
 * uma requisição recusada é um modal que continua aberto com a seleção
 * intacta. `password` é o que a tela lê para não fechar nada.
 *
 * `action` entra porque o 422 de nível de requisição não tem um único
 * significado: "informe o motivo da rejeição" só faz sentido para `REJECT` —
 * nas demais ações cai no fallback genérico.
 *
 * `scope: 'single'` é o pedido de UM extrato feito de uma lista (o menu da
 * linha do Fechamento), como em `describeBatchItemFailure`: ali não há seleção
 * a revisar, e o 400 não pode mandar o operador revisá-la.
 *
 * `scope: 'page'` é o mesmo pedido feito da página do extrato (PP-104 AC7):
 * não há lista a atualizar, então o 400 manda recarregar a página.
 */
export function describeBatchRequestRefusal(
  err: unknown,
  action: BatchStatementAction,
  scope: 'batch' | 'single' | 'page' = 'batch',
): BatchRequestRefusal {
  const code = err instanceof ApiError ? err.code : undefined

  if (code === 'APPROVAL_PASSWORD_REQUIRED') {
    return {
      title: 'Confirme sua senha',
      description: 'Informe sua senha para aprovar. Nenhum extrato foi aprovado.',
      password: true,
    }
  }
  if (code === 'APPROVAL_PASSWORD_INVALID') {
    return {
      title: 'Senha incorreta',
      description: 'A senha não confere com a da sua conta. Nenhum extrato foi aprovado.',
      password: true,
    }
  }
  if (code === 'APPROVAL_PASSWORD_LOCKED') {
    return {
      title: 'Confirmação bloqueada temporariamente',
      description:
        'Tentativas demais com a senha errada. Aguarde alguns minutos e tente de novo — nenhum extrato foi aprovado.',
      password: true,
    }
  }

  return {
    title: 'Nenhum extrato foi movido',
    description: describeApiError(err, {
      byCode: { ...COMMON_API_ERROR_MESSAGES },
      byStatus: {
        400:
          scope === 'page'
            ? // PP-104 AC7: na página do extrato não existe lista a atualizar.
              'O pedido não foi aceito. Recarregue a página do extrato e tente de novo.'
            : scope === 'single'
              ? 'O pedido não foi aceito. Atualize a lista e tente de novo.'
              : 'O pedido não foi aceito — revise a seleção e tente de novo.',
        403: 'Seu perfil não tem permissão para revisar extratos.',
        ...(action === 'REJECT'
          ? {
              // PP-471: na rejeição o 400 pode ser também o motivo acima do
              // limite — pela tela não acontece (o campo já limita), mas cobre
              // a divergência com a API. A frase cobre as duas causas.
              400:
                scope !== 'batch'
                  ? `O pedido não foi aceito — confira se o motivo tem no máximo ${STATEMENT_REJECTION_REASON_MAX_LENGTH} caracteres e tente de novo.`
                  : `O pedido não foi aceito — confira se o motivo tem no máximo ${STATEMENT_REJECTION_REASON_MAX_LENGTH} caracteres e revise a seleção.`,
              422: 'Informe o motivo da rejeição.',
            }
          : {}),
      },
      fallback: 'Não foi possível concluir a ação. Nenhum extrato foi movido.',
    }),
    password: false,
  }
}
