import { apiRequest } from '../../../lib/api/api-client'
import { unreadableResponseError } from '../../../lib/errors/factory'
import type { ApiOperation } from '../../../lib/errors/operations'
import type {
  ReplayAccepted,
  ReplayContext,
  ReplayJob,
  ReplayJobStatus,
  ReplayRequest,
} from '../types/sync-ops.types'

/**
 * O reenvio do TSE por chave (PP-344): `/sync-ops/replay` no voucher-api, que
 * repassa ao gav-tse. Só superadmin Pagana com `canReplayTseRecords`.
 *
 * O POST e o GET do andamento vão com `skipHealthNotification`: um 502/503
 * aqui é o gav-tse recusando ou fora do ar, não o Elo — o aviso global de
 * "sistema indisponível" mentiria. A tela mostra o erro no lugar.
 */
const BASE = '/sync-ops/replay'

const JOB_STATUSES: readonly ReplayJobStatus[] = ['running', 'succeeded', 'failed', 'orphaned']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** 2xx fora do formato: ilegível (não se repete, e não vira aceite). */
function unreadable(op: ApiOperation, detail: string): never {
  throw unreadableResponseError(op, {
    status: 200,
    technicalMessage: `Resposta de ${BASE} fora do formato esperado: ${detail}`,
  })
}

/** `GET /sync-ops/replay/context`. */
export async function getReplayContext(): Promise<ReplayContext> {
  const op = 'syncOps.replayContext'
  const body = await apiRequest<unknown>(`${BASE}/context`, { op })
  if (
    !isRecord(body) ||
    !Array.isArray(body.resources) ||
    typeof body.maxKeys !== 'number' ||
    typeof body.reasonMinLength !== 'number' ||
    !isRecord(body.emailFlags) ||
    !Array.isArray(body.issuedEmailTargets)
  ) {
    return unreadable(op, 'contexto')
  }
  return body as unknown as ReplayContext
}

/** `POST /sync-ops/replay` — corpo exato, nunca `from`. */
export async function requestReplay(request: ReplayRequest): Promise<ReplayAccepted> {
  const op = 'syncOps.replay'
  const body = await apiRequest<unknown>(BASE, {
    op,
    method: 'POST',
    body: { resource: request.resource, keys: request.keys, reason: request.reason },
    skipHealthNotification: true,
  })
  if (
    !isRecord(body) ||
    typeof body.jobId !== 'string' ||
    typeof body.resource !== 'string' ||
    typeof body.requested !== 'number' ||
    typeof body.estimated !== 'number'
  ) {
    return unreadable(op, 'aceite sem jobId')
  }
  return body as unknown as ReplayAccepted
}

/** `GET /sync-ops/replay/{jobId}`. */
export async function getReplayJob(jobId: string): Promise<ReplayJob> {
  const op = 'syncOps.replayJob'
  const body = await apiRequest<unknown>(`${BASE}/${encodeURIComponent(jobId)}`, {
    op,
    skipHealthNotification: true,
  })
  if (
    !isRecord(body) ||
    typeof body.jobId !== 'string' ||
    !JOB_STATUSES.includes(body.status as ReplayJobStatus) ||
    typeof body.processed !== 'number' ||
    typeof body.emitted !== 'number' ||
    typeof body.skipped !== 'number' ||
    typeof body.estimated !== 'number' ||
    typeof body.terminal !== 'boolean'
  ) {
    return unreadable(op, 'andamento')
  }
  return body as unknown as ReplayJob
}
