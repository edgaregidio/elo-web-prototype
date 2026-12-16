import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { formatDateTime } from '../../../lib/format'
import { METHOD_LABELS } from '../timeline-labels'
import type { ValidationAction, ValidationOutcome, VoucherValidation } from '../types/voucher.types'

const ACTION_LABELS: Record<ValidationAction, string> = {
  VALIDATE: 'Validação',
  CONSUME: 'Consumo',
  READ: 'Leitura',
}

const OUTCOME_LABELS: Record<ValidationOutcome, string> = {
  SUCCESS: 'Sucesso',
  ALREADY_CONSUMED: 'Já consumido',
  EXPIRED: 'Expirado',
  WRONG_ESTABLISHMENT: 'Estabelecimento incorreto',
  UNKNOWN_CODE: 'Código desconhecido',
  BLOCKED: 'Bloqueado',
}

const TONES: Record<ValidationOutcome, BadgeTone> = {
  SUCCESS: 'green',
  ALREADY_CONSUMED: 'amber',
  EXPIRED: 'amber',
  WRONG_ESTABLISHMENT: 'red',
  UNKNOWN_CODE: 'red',
  BLOCKED: 'red',
}

/** Resultado que esta Web ainda não conhece: rótulo cru e tom neutro, nunca vazio. */
const toneOf = (outcome: ValidationOutcome): BadgeTone => TONES[outcome] ?? 'slate'
const labelOf = (outcome: ValidationOutcome): string => OUTCOME_LABELS[outcome] ?? outcome

export function VoucherValidationsTable({ items }: { items: VoucherValidation[] }) {
  if (items.length === 0) {
    return <p className="text-sm font-medium text-text-muted">Nenhuma validação registrada.</p>
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-border/60 bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm border-collapse">
        <thead className="border-b border-border/60 bg-surface text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          <tr>
            <th className="p-3">Data</th>
            <th className="p-3">Ação</th>
            <th className="p-3">Método</th>
            <th className="p-3">Resultado</th>
            <th className="p-3">Estabelecimento</th>
            <th className="p-3">Conexão</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/40 bg-surface">
          {items.map((v) => (
            <tr key={v.id}>
              <td className="p-3 text-text-muted">{formatDateTime(v.occurredAt)}</td>
              <td className="p-3 font-medium text-text-base">
                {ACTION_LABELS[v.action] ?? v.action}
              </td>
              <td className="p-3 text-text-muted">{METHOD_LABELS[v.method] ?? v.method}</td>
              <td className="p-3">
                <StatusBadge tone={toneOf(v.outcome)} label={labelOf(v.outcome)} />
              </td>
              <td className="p-3 text-text-base">{v.establishment?.name ?? '—'}</td>
              <td className="p-3 text-text-muted">{v.offline ? 'Offline' : 'Online'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
