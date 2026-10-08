/**
 * O vocabulário do reenvio do TSE por chave (PP-344), espelhando os DTOs de
 * `apps/voucher-api/src/sync-ops/dto/` no pagana-catalog-apps. Só tipos:
 * importe com `import type` (`verbatimModuleSyntax`).
 */

export type TseReplayResource =
  | 'couple'
  | 'gift'
  | 'giftType'
  | 'supplier'
  | 'company'
  | 'businessUnit'
  | 'pjBeneficiary'
  | 'employeeBeneficiary'

export interface ReplayResourceOption {
  value: TseReplayResource
  label: string
}

export interface ReplayEmailTarget {
  kind: 'COMPANY' | 'BUSINESS_UNIT'
  id: string
  name: string
  companyName: string
  /**
   * Só numa EMPRESA: as unidades dela que NÃO mandam e-mail (linha própria
   * que não manda ou fora do escopo). Vazio numa unidade.
   */
  exceptUnits: string[]
}

/** `GET /sync-ops/replay/context` — o que a tela precisa antes de confirmar. */
export interface ReplayContext {
  resources: ReplayResourceOption[]
  maxKeys: number
  reasonMinLength: number
  reasonMaxLength: number
  emailFlags: { voucherIssuedEmail: boolean; voucherCancelledEmail: boolean }
  issuedEmailTargets: ReplayEmailTarget[]
}

export interface ReplayRequest {
  resource: TseReplayResource
  keys: string[]
  reason: string
}

/** O 202 de `POST /sync-ops/replay`. */
export interface ReplayAccepted {
  jobId: string
  resource: TseReplayResource
  requested: number
  estimated: number
}

export type ReplayJobStatus = 'running' | 'succeeded' | 'failed' | 'orphaned'

/** `GET /sync-ops/replay/{jobId}`. */
export interface ReplayJob {
  jobId: string
  resource: string
  status: ReplayJobStatus
  estimated: number
  total: number | null
  processed: number
  emitted: number
  skipped: number
  terminal: boolean
  startedAt: string
  finishedAt: string | null
  error: string | null
}
