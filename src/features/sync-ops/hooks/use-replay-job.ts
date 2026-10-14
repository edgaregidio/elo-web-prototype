import { useQuery, type Query } from '@tanstack/react-query'
import { ApiError } from '../../../lib/api/api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { getReplayJob } from '../api/sync-ops-api'
import type { ReplayJob } from '../types/sync-ops.types'

/**
 * De quanto em quanto tempo a tela pergunta o andamento. A API admin do
 * gav-tse aceita 10 chamadas por minuto por rota, divididas por TODO o Elo
 * (um token só): 6 por minuto deixa folga para outra aba ou outro operador.
 */
// O MESMO valor de `SYNC_OPS_REPLAY_POLL_MS` no voucher-api: o cache de
// andamento do servidor vale exatamente este intervalo. Mudou aqui, mude lá.
export const REPLAY_JOB_POLL_MS = 10_000

/**
 * Para de perguntar quando o job terminou (`terminal`) ou quando o gav-tse não
 * o conhece mais (404: não vai voltar a existir). Um 503/429 no meio NÃO para:
 * o reenvio continua lá, e a tela mostra um aviso sem perder a última leitura.
 */
export function replayJobPollInterval(query: Query<ReplayJob, Error>): number | false {
  if (query.state.data?.terminal) return false
  const error = query.state.error
  if (error instanceof ApiError && error.status === 404) return false
  return REPLAY_JOB_POLL_MS
}

export function useReplayJob(jobId: string | null) {
  return useQuery({
    queryKey: queryKeys.syncOps.replayJob(jobId ?? ''),
    queryFn: () => getReplayJob(jobId as string),
    enabled: jobId !== null,
    staleTime: 0,
    refetchInterval: replayJobPollInterval,
    refetchIntervalInBackground: false,
    // O orçamento é o da API admin do gav-tse (10/min, do Elo inteiro): o
    // próximo ciclo já é a nova tentativa, e voltar à aba não pergunta de novo.
    retry: false,
    refetchOnWindowFocus: false,
  })
}
