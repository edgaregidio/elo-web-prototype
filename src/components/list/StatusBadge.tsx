import { useId } from 'react'

const TONES = {
  green: 'bg-green-500/10 text-green-600 border-green-500/20',
  amber: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  red: 'bg-red-500/10 text-red-600 border-red-500/20',
  slate: 'bg-slate-500/10 text-slate-600 border-slate-500/20',
  /** Referência quantitativa (PP-95): token próprio em `index.css`, fora das cores de status. */
  quantitative: 'bg-quantitative/10 text-quantitative border-quantitative/30',
} as const

export type BadgeTone = keyof typeof TONES

const BADGE = 'inline-flex items-center px-3 py-1 rounded-full text-xs font-black border'

/**
 * `hint` explica o selo: o selo recebe foco pelo teclado e a explicação
 * aparece num balão visível no hover e no foco, ligado por
 * `aria-describedby` — vira a descrição acessível, então o leitor de tela
 * lê o nome do selo e depois a explicação.
 */
export function StatusBadge({
  tone,
  label,
  hint,
}: {
  tone: BadgeTone
  label: string
  hint?: string
}) {
  const hintId = useId()

  if (!hint) return <span className={`${BADGE} ${TONES[tone]}`}>{label}</span>

  return (
    <span className="group relative inline-flex">
      <span
        className={`${BADGE} ${TONES[tone]} focus-visible:outline-2 focus-visible:outline-offset-2`}
        tabIndex={0}
        aria-describedby={hintId}
      >
        {label}
      </span>
      <span
        id={hintId}
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 w-max max-w-60 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold normal-case tracking-normal text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {hint}
      </span>
    </span>
  )
}
