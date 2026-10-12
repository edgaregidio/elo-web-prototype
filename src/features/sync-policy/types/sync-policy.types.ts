/**
 * Política de sincronização por empresa e por unidade (PP-345).
 *
 * Espelha o voucher-api:
 * - `PUT /companies/{id}/sync-policy` e `PUT /units/{id}/sync-policy` (corpo:
 *   {@link WriteSyncPolicyBody}) → {@link SyncPolicyWriteResponse};
 * - `GET /sync-policy/status` → {@link SyncPolicyStatusResponse}.
 *
 * Para a leitura por empresa/unidade (`policy`, `policyRow`, `scopeEntry`,
 * `tseId`) ver `features/companies/types/company.types.ts`.
 */

export const SYNC_POLICY_STATUSES = ['ACTIVE', 'PAUSED', 'INACTIVE'] as const
export type SyncPolicyStatus = (typeof SYNC_POLICY_STATUSES)[number]

/**
 * O corpo do PUT. É a política INTEIRA, não um patch. Numa unidade, omitir
 * `syncFrom` (chave ausente, nunca `null`) quer dizer "herdar da empresa".
 */
export interface WriteSyncPolicyBody {
  status: SyncPolicyStatus
  syncVouchers: boolean
  sendIssuedEmail: boolean
  syncFrom?: string
}

/** O que importa da resposta do PUT: a versão publicada por esta escrita. */
export interface SyncPolicyWriteResponse {
  version: number
}

export const SYNC_POLICY_PUSH_STATUSES = [
  'NEVER_PUBLISHED',
  'PENDING',
  'CONFIRMED',
  'UNCONFIRMED',
  'REJECTED',
] as const
export type SyncPolicyPushStatus = (typeof SYNC_POLICY_PUSH_STATUSES)[number]

export interface SyncPolicyPush {
  status: SyncPolicyPushStatus
  /** A última versão PUBLICADA (o contador global). Nula em `NEVER_PUBLISHED`. */
  version: number | null
  requestedAt: string | null
  acceptedAt: string | null
  error: string | null
}

/** A política em vigor no gav-tse, lida ao vivo — sem o documento. */
export interface SyncPolicyRemote {
  reachable: boolean
  /** `false` = o gav-tse nunca recebeu política. Nulo quando não se sabe. */
  present: boolean | null
  version: number | null
  receivedAt: string | null
  appliedAt: string | null
  matchesPublished: boolean | null
  ledgerActive: number | null
  ledgerFrozen: number | null
  error: string | null
  readAt: string
}

export interface SyncPolicyStatusResponse {
  push: SyncPolicyPush
  remote: SyncPolicyRemote
}
