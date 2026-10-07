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

type Settlement = { settledAt: string | null; applied: boolean | null; error: string | null }

/**
 * O rótulo da liquidação de um comando ao TSE, por `applied` — não só por
 * `settledAt`. Liquidar não é aplicar:
 *  - `applied: true` → "concluída"; com `error` junto, "concluída com aviso"
 *    (o `succeeded` sem `tseId` de `settleGiftWrite`: o brinde pode existir no
 *    TSE, mas não foi vinculado — o badge segue WRITTEN, e o texto do aviso
 *    aparece como "Aviso", não "Erro", ao lado);
 *  - `applied: false` → "não aplicada": o gav-tse respondeu sem mudar nada
 *    (ex.: consumo no balcão do Elo de um brinde que alguém baixou no TSE
 *    antes de o espelho trazer essa baixa — a guarda `databaixa is null` do
 *    gav-tse não casa linha nenhuma). A baixa feita NO TSE e espelhada aqui
 *    não chega a este rótulo: desde a PP-301 (catalog-apps#406) a API não a
 *    devolve ao TSE nem mostra os ecos antigos. Na emissão é o FAILED de
 *    `deriveTseState`;
 *  - `applied: null` com `settledAt` → "encerrada", sem afirmar resultado.
 *    NÃO é resposta antiga: é o que o backend grava hoje para um comando que
 *    o gav-tse não conhece (404) — `settleLostGiftWrite`/`settleLost` em
 *    `tse-writeback-sweep.service.ts` liquidam com `error` e sem `applied`
 *    ("liquidado sem saber"). O erro aparece ao lado explicando.
 * Sem `settledAt`: só "solicitada" (pendente) — rótulo `null`, sem linha de liquidação.
 */
function settlementLabel(what: 'Emissão' | 'Baixa', s: Settlement): string | null {
  if (!s.settledAt) return null
  if (s.applied === true) return s.error ? `${what} concluída com aviso` : `${what} concluída`
  if (s.applied === false) return `${what} não aplicada`
  return `${what} encerrada`
}

/** Erro de um comando aplicado é um aviso (o efeito aconteceu); senão, erro. */
const errorLabel = (what: 'emissão' | 'baixa', s: { applied: boolean | null }) =>
  s.applied === true ? `Aviso na ${what}` : `Erro na ${what}`

export function VoucherTseCard({ info }: { info: VoucherTseInfo }) {
  const w = info.issuanceWrite
  const c = info.consumptionWriteback
  // Emissão não enviada (SKIPPED) também nasce liquidada e não aplicada; o
  // motivo já diz tudo, então não ganha um "não aplicada" ao lado.
  const wLabel = w && !w.skippedReason ? settlementLabel('Emissão', w) : null
  const cLabel = c ? settlementLabel('Baixa', c) : null
  return (
    <div className="space-y-3">
      {/* Estado que esta Web ainda não conhece: rótulo cru, tom neutro. */}
      <StatusBadge
        tone={TONES[info.state] ?? 'slate'}
        label={TSE_STATE_LABELS[info.state] ?? info.state}
      />
      <div className="grid grid-cols-2 gap-2">
        {info.source && (
          <MiniMetric
            label="Origem no TSE"
            value={`${info.source.system} #${info.source.sourceId}`}
          />
        )}
        {w?.tseId && <MiniMetric label="Brinde no TSE" value={w.tseId} />}
        {w && <MiniMetric label="Emissão solicitada" value={formatDateTime(w.requestedAt)} />}
        {w && wLabel && <MiniMetric label={wLabel} value={formatDateTime(w.settledAt)} />}
        {w?.error && <MiniMetric label={errorLabel('emissão', w)} value={w.error} />}
        {w?.skippedReason && <MiniMetric label="Emissão não enviada" value={w.skippedReason} />}
        {c && <MiniMetric label="Baixa solicitada" value={formatDateTime(c.requestedAt)} />}
        {c && cLabel && <MiniMetric label={cLabel} value={formatDateTime(c.settledAt)} />}
        {c?.error && <MiniMetric label={errorLabel('baixa', c)} value={c.error} />}
      </div>
    </div>
  )
}
