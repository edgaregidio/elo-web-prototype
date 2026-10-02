import { MiniMetric } from '../../../components/detail/MiniMetric'
import { StatusBadge, type BadgeTone } from '../../../components/list/StatusBadge'
import { formatDateTime } from '../../../lib/format'
import { TSE_STATE_LABELS } from '../timeline-labels'
import type { TseState, VoucherTseInfo } from '../types/voucher.types'

const TONES: Record<TseState, BadgeTone> = {
  MIRRORED: 'slate',
  WRITTEN: 'green',
  PENDING: 'amber',
  SKIPPED: 'slate',
  FAILED: 'red',
  NOT_APPLICABLE: 'slate',
}

export function VoucherTseCard({ info }: { info: VoucherTseInfo }) {
  const w = info.issuanceWrite
  const c = info.consumptionWriteback
  return (
    <div className="space-y-3">
      <StatusBadge tone={TONES[info.state]} label={TSE_STATE_LABELS[info.state]} />
      <div className="grid grid-cols-2 gap-2">
        {info.source && (
          <MiniMetric
            label="Origem no TSE"
            value={`${info.source.system} #${info.source.sourceId}`}
          />
        )}
        {w?.tseId && <MiniMetric label="Brinde no TSE" value={w.tseId} />}
        {w && <MiniMetric label="Emissão solicitada" value={formatDateTime(w.requestedAt)} />}
        {w?.settledAt && (
          <MiniMetric label="Emissão concluída" value={formatDateTime(w.settledAt)} />
        )}
        {w?.error && <MiniMetric label="Erro na emissão" value={w.error} />}
        {w?.skippedReason && <MiniMetric label="Emissão não enviada" value={w.skippedReason} />}
        {c && <MiniMetric label="Baixa solicitada" value={formatDateTime(c.requestedAt)} />}
        {c?.settledAt && <MiniMetric label="Baixa concluída" value={formatDateTime(c.settledAt)} />}
        {c?.error && <MiniMetric label="Erro na baixa" value={c.error} />}
      </div>
    </div>
  )
}
