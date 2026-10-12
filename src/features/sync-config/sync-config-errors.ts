import { SessionGoneError } from '../../lib/api/api-client'
import { ApiError, isNoReliableAnswer, UnreadableResponseError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import { CLIENT_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import type { SyncConfigView } from './types/sync-config.types'

/**
 * A resposta (2xx) não tem o formato que a tela conhece. Melhor parar com um
 * erro do que adivinhar: um documento "completado" com vazios viraria TODOS.
 *
 * É uma resposta ILEGÍVEL como as outras (`UnreadableResponseError`): veio,
 * com sucesso, e não dá para lê-la. Por isso não se repete (formato não
 * melhora tentando de novo: `normalizeError` a lê como `UNKNOWN` com status)
 * e, depois de uma escrita, o resultado é incerto. O status exato do 2xx
 * não chega até aqui (`apiRequest` devolve só o corpo): 200 o representa.
 */
export class UnexpectedSyncConfigResponseError extends UnreadableResponseError {
  constructor(detail: string) {
    super({
      status: 200,
      userMessage: CLIENT_CODE_MESSAGES.UNREADABLE_RESPONSE,
      technicalMessage: `Resposta de /sync-config fora do formato esperado: ${detail}`,
    })
    this.name = 'UnexpectedSyncConfigResponseError'
  }
}

/**
 * Uma escrita que falhou sem uma recusa: o servidor pode já tê-la aplicado.
 * A mesma regra para a mensagem e para recarregar a tela.
 *
 * - sem resposta confiável (rede, timeout, 5xx — `isNoReliableAnswer`);
 * - resposta 2xx ILEGÍVEL (`kind: 'unreadable'`, inclusive fora do formato
 *   desta tela): a escrita chegou, só não se sabe o que ela diz;
 * - qualquer outra exceção (bug no caminho da resposta): na dúvida, incerta.
 *
 * `SessionGoneError` não: a sessão acabou ANTES de a requisição sair, ou
 * depois de o servidor tê-la recusado com 401 — nada foi aplicado.
 */
export function isUncertainWriteError(err: unknown): boolean {
  if (err instanceof SessionGoneError) return false
  if (err instanceof ApiError) return isNoReliableAnswer(err) || err.kind === 'unreadable'
  return true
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
 * O 409 `SYNC_CONFIG_DRAFT_STALE` do `PATCH /sync-config` (PP-315): a
 * `draftRevision` enviada já não é a atual — outro superadmin (ou outra aba)
 * salvou entre a releitura e a gravação. Nada foi gravado.
 */
export function isDraftStale(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === 'SYNC_CONFIG_DRAFT_STALE'
}

/**
 * As recusas do `PATCH /sync-config` que têm `code`. Só chega ao toast quando
 * a releitura depois do 409 também falhou: no caso normal o salvar trata o
 * `SYNC_CONFIG_DRAFT_STALE` como `ConfigChangedError`, com o rascunho atual.
 */
export const SAVE_ERROR_MESSAGES = {
  SYNC_CONFIG_DRAFT_STALE:
    'Outro superadmin salvou o rascunho enquanto você editava, e nada foi gravado. Atualize a tela, confira o rascunho atual e salve de novo.',
} as const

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
