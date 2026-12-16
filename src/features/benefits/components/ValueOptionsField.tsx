import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { formatCentsBRL } from '../../../lib/format'
import { exceedsMaxValue, parseBrlToCents } from '../parse-value-input'

interface ValueOptionsFieldProps {
  /**
   * O rótulo visível do campo de digitação. O componente renderiza o `<label>`
   * ligado ao input por um `id` de `useId` — sem `aria-label` no input, que
   * teria precedência e esconderia este texto do leitor de tela.
   */
  label: string
  value: number[]
  onChange: (cents: number[]) => void
  /** O texto digitado e ainda não adicionado — o formulário recusa o Salvar com ele pendente. */
  onDraftChange?: (draft: string) => void
}

/**
 * A lista de valores possíveis do benefício (spec 2026-10-01 §7.1). Recusa
 * zero, repetido e acima do teto ANTES do POST, cada um com a sua mensagem. A
 * API responde de outro jeito a cada um: lista vazia ou item ≤ 0 é 422
 * `VALUE_OPTIONS_INVALID`; repetido ela aceita e deduplica; acima de
 * `MAX_VALUE_CENTS` (ou não inteiro) é 400 do DTO.
 */
export function ValueOptionsField({
  label,
  value,
  onChange,
  onDraftChange,
}: ValueOptionsFieldProps) {
  const draftId = useId()
  const errorId = `${draftId}-error`
  const [draft, setDraftState] = useState('')
  // A mesma mensagem do toast, também junto ao campo: o toast some sozinho e
  // não é lido por leitor de tela ligado ao input.
  const [error, setError] = useState<string | null>(null)
  const setDraft = (next: string) => {
    setDraftState(next)
    setError(null)
    onDraftChange?.(next)
  }
  const fail = (title: string, message: string) => {
    notify.error(title, message)
    setError(message)
  }

  const add = () => {
    const cents = parseBrlToCents(draft)
    if (cents === null && exceedsMaxValue(draft)) {
      fail('Valor muito alto', 'O valor máximo é R$ 21.474.836,47.')
      return
    }
    if (cents === null) {
      fail(
        'Formato inválido',
        'Digite só números, como 50,00 (sem "R$" nem letras), com valor maior que zero.',
      )
      return
    }
    if (value.includes(cents)) {
      fail('Valor repetido', 'Esse valor já está na lista.')
      return
    }
    onChange([...value, cents].sort((a, b) => a - b))
    setDraft('')
  }

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={draftId} className="-mb-1 block text-sm font-bold text-text-base">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={draftId}
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          placeholder="50,00"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
        />
        <button
          type="button"
          onClick={add}
          className="h-12 shrink-0 rounded-xl border border-border px-4 text-sm font-bold text-text-base hover:border-primary hover:text-primary transition-colors cursor-pointer"
        >
          Adicionar valor
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-semibold text-red-500">
          {error}
        </p>
      )}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((c) => (
            <li
              key={c}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-bold text-text-base"
            >
              {formatCentsBRL(c)}
              <button
                type="button"
                onClick={() => onChange(value.filter((v) => v !== c))}
                aria-label={`Remover ${formatCentsBRL(c)}`}
                className="text-text-muted hover:text-red-600 cursor-pointer"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
