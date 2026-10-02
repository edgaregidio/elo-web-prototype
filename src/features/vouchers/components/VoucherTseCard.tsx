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

type Settlement = { settledAt: string | null; applied: boolean | null }

/**
 * O rótulo da liquidação de um comando ao TSE, por `applied` — não só por
 * `settledAt`. Liquidar não é aplicar: o gav-tse responde `applied: false`
 * sem erro quando não havia o que mudar (ex.: a baixa de um brinde que o TSE
 * já tinha baixado, disparada pelo próprio reflexo `consumeFromTse`). Na
 * emissão, liquidada sem aplicar é o que `deriveTseState` chama de FAILED, e
 * o rótulo acompanha o badge. Sem `settledAt`: só "solicitada" (pendente).
 * `applied` ausente numa liquidação (resposta antiga) não afirma resultado.
 */
function settlementLabel(what: 'Emissão' | 'Baixa', s: Settlement): string | null {
  if (!s.settledAt) return null
  if (s.applied === true) return `${what} concluída`
  if (s.applied === false) return `${what} não aplicada`
  return `${what} encerrada`
}

export function VoucherTseCard({ info }: { info: VoucherTseInfo }) {
  const w = info.issuanceWrite
  const c = info.consumptionWriteback
  // Emissão não enviada (SKIPPED) também nasce liquidada e não aplicada; o
  // motivo já diz tudo, então não ganha um "não aplicada" ao lado.
  const wLabel = w && !w.skippedReason ? settlementLabel('Emissão', w) : null
  const cLabel = c ? settlementLabel('Baixa', c) : null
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
        {w?.settledAt && wLabel && (
          <MiniMetric label={wLabel} value={formatDateTime(w.settledAt)} />
        )}
        {w?.error && <MiniMetric label="Erro na emissão" value={w.error} />}
        {w?.skippedReason && <MiniMetric label="Emissão não enviada" value={w.skippedReason} />}
        {c && <MiniMetric label="Baixa solicitada" value={formatDateTime(c.requestedAt)} />}
        {c?.settledAt && cLabel && (
          <MiniMetric label={cLabel} value={formatDateTime(c.settledAt)} />
        )}
        {c?.error && <MiniMetric label="Erro na baixa" value={c.error} />}
      </div>
    </div>
  )
}
