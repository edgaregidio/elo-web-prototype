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
  /** Frases por `code` da operação (vencem as por status). */
  byCode: Partial<Record<string, string>> = {},
): string {
  if (afterWrite && isUncertainWriteError(err)) {
    return 'Não foi possível confirmar o resultado — a alteração pode ter sido aplicada. A tela foi recarregada: confira antes de repetir.'
  }
  if (err instanceof UnexpectedSyncConfigResponseError) {
    return 'A API respondeu num formato que esta tela não reconhece. Nada foi alterado.'
  }
  return describeApiError(err, {
    byCode: { ...COMMON_API_ERROR_MESSAGES, ...byCode },
    byStatus: {
      // Superadmin Pagana É a regra desta tela, mas o backend exige também a
      // flag `canManageGlobalSyncConfig` (403 sem código): não afirmar só a
      // primeira.
      403: 'Sem permissão para gerenciar a configuração global de sincronização: é preciso ser superadmin Pagana com acesso a esta configuração.',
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

/** O servidor já não é o que a escrita supunha (ver `serverMatches`). */
export class ConfigChangedError extends Error {
  readonly view: SyncConfigView

  constructor(view: SyncConfigView) {
    super('A configuração mudou no servidor')
    this.view = view
  }
}

export const CONFIG_CHANGED_TITLE = 'O rascunho mudou'

/**
 * As recusas do `POST /sync-config/process` que têm `code` no voucher-api
 * (`apps/voucher-api/src/common/api-error.ts`). Todas garantem que NADA foi
 * publicado. Ficam aqui, e não no catálogo compartilhado com o App: só esta
 * tela da Web fala com `/sync-config`.
 */
export const PROCESS_ERROR_MESSAGES = {
  SYNC_CONFIG_DRAFT_STALE:
    'O rascunho foi salvo de novo depois da sua conferência, e nada foi publicado. A tela foi atualizada: confira e processe de novo.',
  SYNC_CONFIG_NO_DRAFT:
    'O servidor não tem rascunho salvo para processar, e nada foi publicado. Salve a configuração como rascunho antes.',
  SYNC_CONFIG_UNFILTERED_UNCONFIRMED:
    'O filtro está todo vazio (= todo o TSE) e a publicação não foi confirmada como tal. Nada foi publicado.',
  SYNC_CONFIG_SCHEMA_REJECTED:
    'O rascunho foi recusado pela validação do gav-tse e nada foi publicado. Revise, salve e processe de novo.',
  SYNC_CONFIG_DOCUMENT_TOO_LARGE:
    'O filtro passaria do tamanho que o gav-tse aceita, e nada foi publicado. Estreite o filtro.',
} as const
