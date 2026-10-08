const TONES = {
  green: 'bg-green-500/10 text-green-600 border-green-500/20',
  amber: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  red: 'bg-red-500/10 text-red-600 border-red-500/20',
  slate: 'bg-slate-500/10 text-slate-600 border-slate-500/20',
  /** Referência quantitativa (PP-95): token próprio em `index.css`, fora das cores de status. */
  quantitative: 'bg-quantitative/10 text-quantitative border-quantitative/30',
} as const

export type BadgeTone = keyof typeof TONES

/**
 * `hint` explica o selo: vira `title` (cursor) e entra no `aria-label`, e o
 * selo passa a receber foco pelo teclado para que a explicação também chegue
 * a quem não usa o mouse.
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
  return (
    <span
      className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-black border ${TONES[tone]}`}
      {...(hint ? { title: hint, 'aria-label': `${label}: ${hint}`, tabIndex: 0 } : {})}
    >
      {label}
    </span>
  )
}
