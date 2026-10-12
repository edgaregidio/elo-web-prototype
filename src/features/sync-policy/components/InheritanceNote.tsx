import type { BusinessUnit, Company } from '../../companies/types/company.types'
import { POLICY_STATUS_LABELS } from '../policy-diff'
import { formatSyncFrom } from '../sync-from'

const yesNo = (value: boolean) => (value ? 'sim' : 'não')

/**
 * Linha GRAVADA × política EFETIVA de uma unidade (PP-345, R3.4): o que
 * alguém configurou para ela e o que de fato vale.
 */
export function InheritanceNote({
  unit,
  company,
}: {
  unit: Pick<BusinessUnit, 'policy' | 'policyRow' | 'scopeEntry'>
  company: Pick<Company, 'scopeEntry'>
}) {
  const row = unit.policyRow
  const effective = unit.policy
  const effectiveText = `${POLICY_STATUS_LABELS[effective.status] ?? effective.status} · vouchers ${yesNo(
    effective.syncVouchers,
  )} · e-mail ${yesNo(effective.sendIssuedEmail)}${
    effective.syncFrom ? ` · desde ${formatSyncFrom(effective.syncFrom)}` : ''
  }`

  let explanation: string
  if (!row) {
    explanation = 'Sem política própria: vale a da empresa.'
  } else if (!company.scopeEntry.included) {
    explanation =
      'A linha gravada não se aplica enquanto a empresa não sincroniza: vale a política da empresa.'
  } else if (unit.scopeEntry.syncFromInherited && unit.scopeEntry.included) {
    explanation = 'Política própria; a data de início é a da empresa.'
  } else {
    explanation = 'Política própria.'
  }

  return (
    <div
      role="note"
      aria-label="Herança da política"
      className="text-xs font-medium text-text-muted"
    >
      <p>{explanation}</p>
      {row && (
        <p>
          Gravado: {POLICY_STATUS_LABELS[row.status] ?? row.status} · vouchers{' '}
          {yesNo(row.syncVouchers)} · e-mail {yesNo(row.sendIssuedEmail)} ·{' '}
          {row.syncFrom ? `desde ${formatSyncFrom(row.syncFrom)}` : 'data herdada'}
        </p>
      )}
      <p>Vale: {effectiveText}</p>
    </div>
  )
}
