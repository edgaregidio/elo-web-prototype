import { useId } from 'react'
import type { ParsedReplayKeys } from '../parse-keys'
import type { ReplayContext, TseReplayResource } from '../types/sync-ops.types'

/** Quantas inválidas a tela lista antes de resumir em "+N". */
const INVALID_PREVIEW = 20

const fieldLabel = 'text-[11px] font-semibold uppercase tracking-wider text-text-muted'
const fieldBox =
  'rounded-2xl border border-border bg-input px-4 py-3 text-sm font-normal text-text-base outline-none focus:border-primary transition-colors disabled:opacity-45'

export interface ReplayFormState {
  resource: TseReplayResource | ''
  keysText: string
  reason: string
}

interface ReplayFormProps {
  context: ReplayContext | undefined
  state: ReplayFormState
  parsed: ParsedReplayKeys
  /** O mínimo do motivo, o MESMO número com que a página decide `canReview`. */
  reasonMin: number
  canReview: boolean
  onChange: (next: ReplayFormState) => void
  onReview: () => void
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * O formulário do reenvio: recurso, chaves coladas e motivo. Valida com os
 * MESMOS números do servidor (`context`) e só habilita "Revisar e reenviar"
 * com a lista toda válida, dentro do limite, e o motivo com o mínimo.
 */
export function ReplayForm({
  context,
  state,
  parsed,
  reasonMin,
  canReview,
  onChange,
  onReview,
}: ReplayFormProps) {
  const id = useId()
  const reasonLength = state.reason.trim().length
  // 457 = os 500 do gav-tse menos a marca ` [elo:<id>]` que o servidor anexa.
  const reasonMax = context?.reasonMaxLength ?? 457
  const hidden = parsed.invalid.length - INVALID_PREVIEW

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6">
      <label className="flex flex-col gap-1" htmlFor={`${id}-resource`}>
        <span className={fieldLabel}>Recurso</span>
        <select
          id={`${id}-resource`}
          aria-label="Recurso"
          value={state.resource}
          disabled={!context}
          onChange={(e) =>
            onChange({ ...state, resource: e.target.value as TseReplayResource | '' })
          }
          className={fieldBox}
        >
          <option value="">Selecione o recurso do TSE</option>
          {context?.resources.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1" htmlFor={`${id}-keys`}>
        <span className={fieldLabel}>Chaves do TSE</span>
        <textarea
          id={`${id}-keys`}
          aria-label="Chaves do TSE"
          rows={6}
          value={state.keysText}
          disabled={!context}
          placeholder="Cole os ids do TSE separados por espaço, vírgula ou quebra de linha"
          onChange={(e) => onChange({ ...state, keysText: e.target.value })}
          className={`${fieldBox} font-mono`}
        />
      </label>
      <div data-testid="replay-keys-summary" className="text-sm font-medium text-text-muted">
        {plural(parsed.valid.length, 'válida', 'válidas')}
        {parsed.duplicates > 0 &&
          ` · ${plural(parsed.duplicates, 'repetida removida', 'repetidas removidas')}`}
        {parsed.invalid.length > 0 && (
          <span className="text-red-600">
            {' · '}
            {plural(parsed.invalid.length, 'inválida', 'inválidas')}
          </span>
        )}
        {parsed.overLimit > 0 && context && (
          <span className="text-red-600">
            {' · '}
            {parsed.overLimit} acima do limite de {context.maxKeys}
          </span>
        )}
      </div>
      {parsed.invalid.length > 0 && (
        <p className="text-sm text-red-600">
          Não são ids do TSE (número inteiro positivo, sem zero à esquerda, até 18 dígitos):{' '}
          <span data-testid="replay-keys-invalid" className="font-mono">
            {parsed.invalid.slice(0, INVALID_PREVIEW).join(', ')}
            {hidden > 0 && ` +${hidden}`}
          </span>
        </p>
      )}

      <label className="flex flex-col gap-1" htmlFor={`${id}-reason`}>
        <span className={fieldLabel}>Motivo</span>
        <textarea
          id={`${id}-reason`}
          aria-label="Motivo"
          rows={3}
          maxLength={reasonMax}
          value={state.reason}
          disabled={!context}
          placeholder="Por que este reenvio é necessário? Vai para a trilha de auditoria."
          onChange={(e) => onChange({ ...state, reason: e.target.value })}
          className={fieldBox}
        />
      </label>
      <p className="text-xs text-text-muted">
        {reasonLength < reasonMin
          ? `Mínimo de ${reasonMin} caracteres (${reasonLength}/${reasonMin}).`
          : `${reasonLength}/${reasonMax} caracteres.`}
      </p>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={!canReview}
          onClick={onReview}
          className="rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors cursor-pointer disabled:opacity-45 disabled:hover:bg-primary disabled:cursor-not-allowed"
        >
          Revisar e reenviar
        </button>
      </div>
    </section>
  )
}
