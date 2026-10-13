import { useId, useState, type KeyboardEvent } from 'react'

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
 * `hint` explica o selo. O selo vira o gatilho de um tooltip (padrão WAI-ARIA):
 * um `<button>` focável pelo teclado, com a explicação ligada por
 * `aria-describedby` — o leitor de tela lê o nome do selo e depois a
 * explicação. O balão visível só entra no DOM enquanto aberto (hover ou
 * foco): sempre presente, mesmo invisível, ele contava para o overflow do
 * contêiner de scroll das tabelas e criava barra de rolagem fantasma na
 * última linha. `Escape` fecha o balão sem tirar o foco (WCAG 1.4.13); a
 * descrição acessível continua disponível num `sr-only`.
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
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  if (!hint) return <span className={`${BADGE} ${TONES[tone]}`}>{label}</span>

  const show = () => {
    setDismissed(false)
    setOpen(true)
  }
  const hide = () => setOpen(false)
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Escape') setDismissed(true)
  }
  const visible = open && !dismissed

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={onKeyDown}
    >
      <button
        type="button"
        className={`${BADGE} ${TONES[tone]} cursor-default focus-visible:outline-2 focus-visible:outline-offset-2`}
        aria-describedby={hintId}
      >
        {label}
      </button>
      {visible ? (
        <span
          id={hintId}
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 w-max max-w-60 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold normal-case tracking-normal text-white shadow-lg"
        >
          {hint}
        </span>
      ) : (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
    </span>
  )
}
