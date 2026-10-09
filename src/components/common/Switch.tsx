import type { ReactNode } from 'react'

interface SwitchProps {
  /** Texto visível ao lado do controle — vira o nome acessível automaticamente (conteúdo do próprio botão). */
  label?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** Realça a borda em vermelho e marca `aria-invalid`; quem usa decide quando (ex.: submit sem marcar um obrigatório). */
  error?: boolean
  /**
   * Nome acessível explícito — obrigatório sem `label` visível (ex.:
   * "selecionar todos" numa tabela); opcional com `label`, para encurtar o
   * nome quando o texto visível é longo ou tem valores que mudam.
   */
  'aria-label'?: string
}

/**
 * Liga/desliga acessível (PP-286), para substituir `<input type="checkbox">`
 * em opções independentes — nunca em seleção múltipla de uma lista ou
 * tabela, onde o checkbox continua sendo o padrão certo.
 *
 * Um `<button>` só, não um checkbox estilizado: o navegador já lhe dá foco e
 * ativação por teclado (Enter/Espaço) de graça, e o texto do `label` dentro
 * dele é o nome acessível por si só — sem precisar de `<label htmlFor>` nem
 * de um `role="switch"` colado num `<input>` nativo (o padrão antigo que
 * este componente substitui), que anuncia o papel errado pro leitor de tela
 * sem mudar a aparência.
 */
export function Switch({
  label,
  checked,
  onChange,
  disabled = false,
  error = false,
  'aria-label': ariaLabel,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-invalid={error || undefined}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-3 rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      }`}
    >
      {label && <span className="text-sm text-text-base">{label}</span>}
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
          checked ? 'bg-primary' : 'bg-border'
        } ${error ? 'ring-2 ring-red-400' : ''}`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  )
}
