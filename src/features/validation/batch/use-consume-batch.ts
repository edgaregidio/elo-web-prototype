import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isSessionEndError } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import {
  isReportedGlobally,
  normalizeError,
  resolveUserMessage,
  webErrorPresenter,
} from '../../../lib/errors'
import { PARTNER_TODAY_QUERY_KEY } from '../../partner/query-keys'
import { consumeBatch } from '../api/validations-api'
import { buildBatchEvents } from './build-batch-events'
import { isIdempotencyKeyConflict, mayHaveBeenRecorded } from '../validation-failure-policy'
import { BATCH_LIMIT, type BatchItem, type BatchQueueStore } from './batch-queue-store'

/** Recusa local, sem chamar a API: o lote não cabe em um `POST /validations`. */
export class BatchTooLargeError extends Error {
  readonly size: number

  constructor(size: number) {
    super(`Lote com ${size} itens (máximo ${BATCH_LIMIT})`)
    this.name = 'BatchTooLargeError'
    this.size = size
  }
}

/**
 * Baixa em lote (PP-743): um `POST /validations` com um `CONSUME` por item. A
 * resposta é gravada item a item na fila, pela posição; um item sem resposta
 * (resposta curta) fica `uncertain`. Erro do request inteiro: os itens voltam a
 * `queued` (429/403/400/409) ou ficam `uncertain` (rede, 5xx, resposta ilegível, PP-745) e o erro é apresentado aqui (a flag evita o toast duplicado do
 * default global).
 */
export function useConsumeBatch(store: BatchQueueStore) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (items: readonly BatchItem[]) => {
      if (items.length > BATCH_LIMIT) throw new BatchTooLargeError(items.length)
      const ids = items.map((item) => item.id)
      store.markSending(ids, new Date().toISOString())
      // Relê da fila: o `occurredAt` recém-fixado é o que vai no corpo.
      const sending = items.map((item) => store.getSnapshot().find((i) => i.id === item.id) ?? item)
      const results = await consumeBatch(buildBatchEvents(sending, new Date().toISOString()))
      const answered: Array<{ id: string; result: (typeof results)[number] }> = []
      const unanswered: string[] = []
      ids.forEach((id, index) => {
        const result = results[index]
        if (result) answered.push({ id, result })
        else unanswered.push(id)
      })
      store.setResults(answered)
      if (unanswered.length > 0) store.markUncertain(unanswered)
      return results
    },
    meta: { skipGlobalErrorToast: true },
    // "Hoje" e a soma do dia refletem a baixa assim que o POST responde, sem esperar
    // o "Concluir". Também na falha: com rede/5xx o lote pode ter sido gravado.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: PARTNER_TODAY_QUERY_KEY })
    },
    onError: (error, items) => {
      if (error instanceof BatchTooLargeError) {
        // Mesmo texto do 413 da API (dicionário de `validation.consume`).
        const tooLarge = new ApiError({
          status: 413,
          op: 'validation.consume',
          userMessage: resolveUserMessage({ op: 'validation.consume', status: 413 }),
          technicalMessage: error.message,
        })
        webErrorPresenter.present(normalizeError(tooLarge), { title: 'Não foi possível confirmar' })
        return
      }
      const ids = items.map((item) => item.id)
      const appError = normalizeError(error)
      // Rede, 5xx ou resposta ilegível: o lote pode ter sido gravado sem o cliente saber.
      // As chaves ficam como estão — o reenvio devolve `replayed: true` em vez de baixar de novo.
      // 429/403/400/413 e o 409 de idempotência provam que nada foi gravado com essas chaves.
      if (isIdempotencyKeyConflict(appError)) {
        // O 409 condena a chave: o reenvio só funciona com chave nova — mas só para quem
        // nunca foi enviado. Um item que já estava `uncertain` pode ter sido gravado
        // por um envio anterior; chave nova baixaria o voucher duas vezes. Esse fica
        // `uncertain` com a mesma chave (e o `occurredAt` original).
        const sentBefore = items
          .filter((item) => item.status === 'uncertain')
          .map((item) => item.id)
        const neverSent = ids.filter((id) => !sentBefore.includes(id))
        if (neverSent.length > 0) store.renewKeys(neverSent)
        if (sentBefore.length > 0) store.markUncertain(sentBefore)
      } else if (mayHaveBeenRecorded(appError)) {
        store.markUncertain(ids)
      } else {
        store.setStatus(ids, 'queued')
      }
      // A sessão acabou no meio da baixa: o api-client já encerrou.
      if (isSessionEndError(error)) return
      // Rede/servidor: o banner global já cobre.
      if (isReportedGlobally(error)) return
      webErrorPresenter.present(appError, { title: 'Não foi possível dar baixa' })
    },
  })
}
