import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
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

/**
 * O código do brinde no TSE (PP-879), em monoespaçado e com botão de copiar.
 * Não reusa `VoucherCode`: aquele é o código de 6 caracteres do voucher, e o
 * aviso de cópia dele fala em "voucher" — este é outro identificador, só da
 * central, e só aparece neste card (decisão do dono do produto: nem lista, nem
 * PDF, nem telas de parceiro).
 */
function GiftCodeValue({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      notify.success(
        'Código do brinde copiado!',
        `O código do brinde no TSE (${code}) foi copiado.`,
      )
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      notify.error('Erro ao copiar', 'Não foi possível copiar o código do brinde no TSE.')
    }
  }

  return (
    <span className="inline-flex items-center gap-2 max-w-full">
      {/* `min-w-0`: item flex não encolhe abaixo do conteúdo sem ele, e o
          `overflow-x-auto` nunca rolaria — o código vazaria do card no celular. */}
      <span
        className="font-mono whitespace-nowrap overflow-x-auto min-w-0"
        data-slot="tse-gift-code"
      >
        {code}
      </span>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="shrink-0 p-1 hover:bg-input rounded-lg transition-colors text-text-muted hover:text-text-base cursor-pointer"
        title="Copiar código do brinde"
        aria-label="Copiar código do brinde"
      >
        {copied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
      </button>
    </span>
  )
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
      {/* Estado que esta Web ainda não conhece: rótulo cru, tom neutro. */}
      <StatusBadge
        tone={TONES[info.state] ?? 'slate'}
        label={TSE_STATE_LABELS[info.state] ?? info.state}
      />
      <div className="grid grid-cols-2 gap-2">
        {/* PP-879: em qualquer estado. Ocupa as duas colunas — 22 dígitos não
            cabem em meia coluna sem quebrar. `undefined` (API antiga) = ausente. */}
        {info.giftCode && (
          <MiniMetric
            label="Código do brinde (TSE)"
            value={<GiftCodeValue code={info.giftCode} />}
            className="col-span-2"
          />
        )}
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
