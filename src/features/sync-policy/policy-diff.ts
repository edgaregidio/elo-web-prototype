import type { SyncPolicyRow } from '../companies/types/company.types'
import { formatSyncFrom } from './sync-from'
import type { WriteSyncPolicyBody } from './types/sync-policy.types'

/** Rótulos pt-BR do status da política. */
export const POLICY_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Ativa',
  PAUSED: 'Pausada',
  INACTIVE: 'Inativa',
}

export interface PolicyChange {
  field: 'status' | 'syncVouchers' | 'sendIssuedEmail' | 'syncFrom'
  label: string
  from: string
  to: string
}

const yesNo = (value: boolean) => (value ? 'Sim' : 'Não')

/**
 * O que muda, campo a campo, entre a linha GRAVADA e a proposta (PP-345,
 * R3.5) — o que a confirmação mostra antes de salvar. Sem linha gravada, o
 * "antes" é "não configurado". `syncFrom` ausente na proposta de unidade é
 * "herda da empresa".
 */
export function policyDiff(
  current: SyncPolicyRow | null,
  proposed: WriteSyncPolicyBody,
  scope: 'company' | 'unit',
): PolicyChange[] {
  const none = 'não configurado'
  const dateLabel = (iso: string | null | undefined) =>
    iso ? formatSyncFrom(iso) : scope === 'unit' ? 'herda da empresa' : 'sem data'
  const pairs: PolicyChange[] = [
    {
      field: 'status',
      label: 'Situação',
      from: current ? (POLICY_STATUS_LABELS[current.status] ?? current.status) : none,
      to: POLICY_STATUS_LABELS[proposed.status],
    },
    {
      field: 'syncVouchers',
      label: 'Sincronizar vouchers',
      from: current ? yesNo(current.syncVouchers) : none,
      to: yesNo(proposed.syncVouchers),
    },
    {
      field: 'sendIssuedEmail',
      label: 'Enviar e-mail na emissão',
      from: current ? yesNo(current.sendIssuedEmail) : none,
      to: yesNo(proposed.sendIssuedEmail),
    },
    {
      field: 'syncFrom',
      label: 'Sincronizar a partir de',
      from: current ? dateLabel(current.syncFrom) : none,
      to: dateLabel(proposed.syncFrom),
    },
  ]
  return pairs.filter((pair) => {
    if (pair.field !== 'syncFrom') return pair.from !== pair.to
    // A data compara pelo INSTANTE: um valor antigo fora da meia-noite e a
    // mesma data reescrita à meia-noite são uma mudança real.
    return !current || (current.syncFrom ?? null) !== (proposed.syncFrom ?? null)
  })
}
