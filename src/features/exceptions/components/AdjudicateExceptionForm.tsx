import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { formatCentsBRL } from '../../../lib/format'
import { parseBrlToCents } from '../../benefits/parse-value-input'
import type { AdjudicateExceptionInput, ExceptionDecision } from '../api/exceptions-api'

type UiDecision = 'APPROVE_FULL' | 'APPROVE_PARTIAL' | 'REJECT'

const DECISION_OPTIONS: { id: UiDecision; label: string }[] = [
  { id: 'APPROVE_FULL', label: 'Aprovar integral' },
  { id: 'APPROVE_PARTIAL', label: 'Aprovar parcial' },
  { id: 'REJECT', label: 'Rejeitar' },
]

/**
 * O formulário de adjudicação (PP-108, `PATCH /exceptions/{id}`).
 *
 * `valueSettledCents` só existe na UI para "Aprovar parcial" — integral
 * deriva o valor cheio no backend, e rejeitar não assenta nada. O motivo é
 * obrigatório em Rejeitar E em Parcial **por regra de PRODUTO**, não da
 * API (que só exige em `REJECTED`) — pedido explícito do ticket.
 */
export function AdjudicateExceptionForm({
  valueClaimedCents,
  submitting,
  onCancel,
  onConfirm,
}: {
  valueClaimedCents: number
  submitting: boolean
  onCancel: () => void
  onConfirm: (input: AdjudicateExceptionInput) => void
}) {
  const [decision, setDecision] = useState<UiDecision | null>(null)
  const [valueDraft, setValueDraft] = useState('')
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)

  const valueCents = decision === 'APPROVE_PARTIAL' ? parseBrlToCents(valueDraft) : null
  const valueValid =
    decision !== 'APPROVE_PARTIAL' || (valueCents !== null && valueCents <= valueClaimedCents)
  const reasonRequired = decision === 'REJECT' || decision === 'APPROVE_PARTIAL'
  const reasonValid = !reasonRequired || reason.trim().length > 0
  const canSubmit = decision !== null && valueValid && reasonValid

  const decisionFor = (ui: UiDecision): ExceptionDecision =>
    ui === 'APPROVE_FULL' ? 'APPROVED' : ui === 'APPROVE_PARTIAL' ? 'SETTLED_PARTIAL' : 'REJECTED'

  const submit = () => {
    if (!decision || !canSubmit) return
    onConfirm({
      decision: decisionFor(decision),
      valueSettledCents: decision === 'APPROVE_PARTIAL' ? (valueCents ?? undefined) : undefined,
      // O campo de motivo só existe em Rejeitar/Parcial: um texto deixado
      // para trás ao trocar para Aprovar integral não pode ir no veredito.
      reason: reasonRequired ? reason.trim() || undefined : undefined,
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-[28px] border border-border bg-card/40 p-6 shadow-sm">
      <h2 className="text-lg font-semibold tracking-tighter text-text-base">Adjudicar</h2>

      {/* Na confirmação os campos travam: o veredito enviado é o que foi
          revisado no aviso. "Voltar" destrava. */}
      <div className="flex flex-col gap-2">
        {DECISION_OPTIONS.map((option) => (
          <label
            key={option.id}
            className="flex items-center gap-2 text-sm font-bold text-text-base"
          >
            <input
              type="radio"
              name="decision"
              value={option.id}
              checked={decision === option.id}
              onChange={() => setDecision(option.id)}
              disabled={confirming}
            />
            {option.label}
          </label>
        ))}
      </div>

      {decision === 'APPROVE_PARTIAL' && (
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Valor aprovado (reclamado: {formatCentsBRL(valueClaimedCents)})
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={valueDraft}
            onChange={(e) => setValueDraft(e.target.value)}
            disabled={confirming}
            placeholder="0,00"
            className="rounded-2xl border border-border bg-page px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
          />
          {valueDraft && !valueValid && (
            <span className="text-xs font-bold text-red-500">
              Valor precisa ser maior que zero e no máximo {formatCentsBRL(valueClaimedCents)}.
            </span>
          )}
        </label>
      )}

      {(decision === 'REJECT' || decision === 'APPROVE_PARTIAL') && (
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Motivo {decision === 'REJECT' ? '(obrigatório)' : '(obrigatório no parcial)'}
          </span>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={confirming}
            className="rounded-2xl border border-border bg-page px-4 py-3 text-sm text-text-base outline-none focus:border-primary resize-none"
          />
        </label>
      )}

      {confirming ? (
        <div
          data-slot="irreversible-warning"
          className="flex flex-col gap-3 rounded-2xl border border-red-400/60 bg-red-400/10 p-4"
        >
          <p className="flex gap-2 text-sm font-bold text-text-base">
            <AlertTriangle size={18} className="shrink-0 text-red-500" aria-hidden="true" />
            Veredito é definitivo. Depois de confirmar, só dá para corrigir abrindo uma nova
            exceção.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirming(false)}
              className="rounded-2xl border border-border px-5 py-2.5 text-sm font-semibold text-text-base cursor-pointer disabled:opacity-40"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={submit}
              className="rounded-2xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-40"
            >
              {submitting ? 'Enviando...' : 'Confirmar veredito'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-2xl border border-border px-5 py-2.5 text-sm font-semibold text-text-base cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => setConfirming(true)}
            className="rounded-2xl bg-primary px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Adjudicar
          </button>
        </div>
      )}
    </div>
  )
}
