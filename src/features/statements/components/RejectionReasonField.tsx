import { useId } from 'react'
import { STATEMENT_REJECTION_REASON_MAX_LENGTH } from '../rejection-reason'

const MAX = STATEMENT_REJECTION_REASON_MAX_LENGTH
/** A partir daqui o contador muda de cor: está perto de acabar. */
const WARN_AT = 100

function remainingLabel(remaining: number): string {
  if (remaining === 0) return `Limite de ${MAX} caracteres atingido`
  if (remaining === 1) return 'Resta 1 caractere'
  return `Restam ${remaining} caracteres`
}

/**
 * O campo do motivo da rejeição de extrato, com o limite da API (PP-471).
 *
 * Um componente para as duas confirmações — a unitária do parceiro
 * (`RejectStatementModal`) e a do fechamento mensal (`BatchConfirmDialog`) —
 * para que o limite, o contador e a acessibilidade não divirjam entre elas.
 * Cada tela continua dona do próprio rótulo e do próprio visual.
 *
 * **O contador conta o que está na caixa**, não o valor cortado: é sobre isso
 * que o `maxLength` age, e um contador que dissesse "restam 5" com a caixa já
 * travada seria mentira. O valor enviado é o cortado, nunca maior que o
 * digitado — então quem cabe na caixa cabe na API.
 *
 * **Leitor de tela**: o contador fica ligado ao campo por `aria-describedby`, e
 * por isso é lido ao focar — não a cada tecla (nada de `aria-live` nele). O
 * único anúncio espontâneo é o de limite atingido, numa região `polite`
 * separada que só tem texto nesse momento.
 */
export function RejectionReasonField({
  value,
  onChange,
  label,
  labelClassName,
  textareaClassName,
  placeholder,
  rows = 3,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  labelClassName: string
  textareaClassName: string
  placeholder?: string
  rows?: number
  disabled?: boolean
}) {
  const id = useId()
  const fieldId = `${id}-reason`
  const counterId = `${id}-reason-counter`
  const remaining = Math.max(0, MAX - value.length)

  // Tons -600/-700 no claro e -400 no escuro: o contador tem 11px, e os -500
  // ficam abaixo de 4,5:1 sobre o `--color-card` claro (WCAG AA).
  const counterTone =
    remaining === 0
      ? 'text-red-600 dark:text-red-400'
      : remaining <= WARN_AT
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-text-muted'

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className={labelClassName}>
        {label}
      </label>
      <textarea
        id={fieldId}
        rows={rows}
        value={value}
        maxLength={MAX}
        disabled={disabled}
        aria-describedby={counterId}
        // O `maxLength` já trava digitação e colagem no navegador; o corte
        // aqui cobre quem muda o valor sem passar por ele.
        onChange={(e) => onChange(e.target.value.slice(0, MAX))}
        placeholder={placeholder}
        className={textareaClassName}
      />
      <p
        id={counterId}
        data-slot="rejection-reason-counter"
        className={`self-end text-[11px] font-bold tabular-nums ${counterTone}`}
      >
        {remainingLabel(remaining)}
      </p>
      <span className="sr-only" aria-live="polite">
        {remaining === 0 ? remainingLabel(0) : ''}
      </span>
    </div>
  )
}
