import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import type { SyncConfigView } from './types/sync-config.types'

/**
 * A resposta não tem o formato que a tela conhece. Melhor parar com um erro
 * do que adivinhar: um documento "completado" com vazios viraria TODOS.
 */
export class UnexpectedSyncConfigResponseError extends Error {
  /** Formato não melhora tentando de novo (ver `shouldRetryRequest`). */
  readonly retryable = false

  constructor(detail: string) {
    super(`Resposta de /sync-config fora do formato esperado: ${detail}`)
    this.name = 'UnexpectedSyncConfigResponseError'
  }
}

/**
 * Uma escrita que falhou sem recusa 4xx (rede, 5xx, resposta ilegível): o
 * servidor pode já tê-la aplicado. A mesma regra para a mensagem e para
 * recarregar a tela.
 */
export function isUncertainWriteError(err: unknown): boolean {
  return !(err instanceof ApiError) || err.isNetworkError || err.isServerError
}

/**
 * A frase de um erro desta tela: escrita de resultado incerto e resposta
 * fora do formato conhecido têm a sua; o resto segue `describeApiError` com
 * o 403 de superadmin e o que cada operação acrescentar.
 */
export function describeSyncConfigError(
  err: unknown,
  fallback: string,
  byStatus: Partial<Record<number, string>> = {},
  /** O erro veio de uma ESCRITA: sem recusa 4xx, o servidor pode já tê-la aplicado. */
  afterWrite = false,
): string {
  if (afterWrite && isUncertainWriteError(err)) {
    return 'Não foi possível confirmar o resultado — a alteração pode ter sido aplicada. A tela foi recarregada: confira antes de repetir.'
  }
  if (err instanceof UnexpectedSyncConfigResponseError) {
    return 'A API respondeu num formato que esta tela não reconhece. Nada foi alterado.'
  }
  return describeApiError(err, {
    byCode: COMMON_API_ERROR_MESSAGES,
    byStatus: {
      403: 'Somente superadmin Pagana pode gerenciar a configuração global de sincronização.',
      ...byStatus,
    },
    fallback,
  })
}

/** A releitura que antecede uma escrita falhou: nada foi gravado. */
export class PreReadError extends Error {
  constructor(cause: unknown) {
    super('Falha ao reler a configuração antes de gravar', { cause })
  }
}

/**
 * No reenvio, o PATCH do publicado JÁ tinha gravado quando a versão nova de
 * outro superadmin apareceu: `restored` = o rascunho foi devolvido à versão
 * nova; `left` = não deu, e o rascunho do servidor ficou com a versão antiga.
 */
export type RetryDraftOutcome = 'restored' | 'left'

/** O servidor já não é o que a escrita supunha (ver `serverMatches`). */
export class ConfigChangedError extends Error {
  readonly view: SyncConfigView
  readonly retryDraft?: RetryDraftOutcome

  constructor(view: SyncConfigView, retryDraft?: RetryDraftOutcome) {
    super('A configuração mudou no servidor')
    this.view = view
    this.retryDraft = retryDraft
  }
}

export const CONFIG_CHANGED_TITLE = 'O rascunho mudou'

/**
 * O servidor não guardou como rascunho a versão publicada: este backend não
 * reenvia por "rascunho igual + processar" (o PP-234 usa `resync`).
 */
export class RetryNotSupportedError extends Error {
  constructor() {
    super('O servidor não aceitou preparar o reenvio')
  }
}

/** A gravação do publicado como rascunho, que prepara o reenvio, falhou: nada foi processado. */
export class RetryPrepareError extends Error {
  constructor(cause: unknown) {
    super('Falha ao preparar o reenvio', { cause })
  }
}
