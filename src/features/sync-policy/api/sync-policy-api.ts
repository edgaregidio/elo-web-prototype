import { apiRequest } from '../../../lib/api/api-client'
import {
  SYNC_POLICY_PUSH_STATUSES,
  type SyncPolicyPush,
  type SyncPolicyRemote,
  type SyncPolicyStatusResponse,
  type SyncPolicyWriteResponse,
  type WriteSyncPolicyBody,
} from '../types/sync-policy.types'

/** A resposta saiu do contrato: a tela recusa em vez de adivinhar. */
export class UnexpectedSyncPolicyResponseError extends Error {
  constructor(detail: string) {
    super(`Resposta inesperada da política de sincronização: ${detail}`)
    this.name = 'UnexpectedSyncPolicyResponseError'
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const boolOrNull = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null)

function parsePush(raw: unknown): SyncPolicyPush {
  if (!isObject(raw)) throw new UnexpectedSyncPolicyResponseError('push ausente')
  const status = raw.status
  if (!SYNC_POLICY_PUSH_STATUSES.includes(status as SyncPolicyPush['status'])) {
    throw new UnexpectedSyncPolicyResponseError('push.status fora do vocabulário')
  }
  return {
    status: status as SyncPolicyPush['status'],
    version: numberOrNull(raw.version),
    requestedAt: textOrNull(raw.requestedAt),
    acceptedAt: textOrNull(raw.acceptedAt),
    error: textOrNull(raw.error),
  }
}

function parseRemote(raw: unknown): SyncPolicyRemote {
  if (!isObject(raw) || typeof raw.reachable !== 'boolean' || typeof raw.readAt !== 'string') {
    throw new UnexpectedSyncPolicyResponseError('remote fora do formato')
  }
  return {
    reachable: raw.reachable,
    present: boolOrNull(raw.present),
    version: numberOrNull(raw.version),
    receivedAt: textOrNull(raw.receivedAt),
    appliedAt: textOrNull(raw.appliedAt),
    matchesPublished: boolOrNull(raw.matchesPublished),
    ledgerActive: numberOrNull(raw.ledgerActive),
    ledgerFrozen: numberOrNull(raw.ledgerFrozen),
    error: textOrNull(raw.error),
    readAt: raw.readAt,
  }
}

/**
 * `GET /sync-policy/status` — o push da última versão publicada da política e
 * a política em vigor no gav-tse. Exige `canConfigureCompanySync`.
 */
export async function getSyncPolicyStatus(): Promise<SyncPolicyStatusResponse> {
  const raw = await apiRequest<unknown>('/sync-policy/status', { op: 'syncPolicy.status' })
  if (!isObject(raw)) throw new UnexpectedSyncPolicyResponseError('corpo ausente')
  return { push: parsePush(raw.push), remote: parseRemote(raw.remote) }
}

function writeResponse(raw: unknown): SyncPolicyWriteResponse {
  if (!isObject(raw) || typeof raw.version !== 'number') {
    throw new UnexpectedSyncPolicyResponseError('a escrita não devolveu a versão')
  }
  return { version: raw.version }
}

/** `PUT /companies/{id}/sync-policy` — a política inteira da empresa. */
export async function writeCompanySyncPolicy(
  companyId: string,
  body: WriteSyncPolicyBody,
): Promise<SyncPolicyWriteResponse> {
  return writeResponse(
    await apiRequest<unknown>(`/companies/${companyId}/sync-policy`, {
      method: 'PUT',
      body,
      op: 'syncPolicy.writeCompany',
    }),
  )
}

/**
 * `PUT /units/{id}/sync-policy` — a política inteira da unidade. Sem
 * `syncFrom` no corpo = herdar a data da empresa.
 */
export async function writeUnitSyncPolicy(
  unitId: string,
  body: WriteSyncPolicyBody,
): Promise<SyncPolicyWriteResponse> {
  return writeResponse(
    await apiRequest<unknown>(`/units/${unitId}/sync-policy`, {
      method: 'PUT',
      body,
      op: 'syncPolicy.writeUnit',
    }),
  )
}
