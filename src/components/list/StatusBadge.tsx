import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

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
 *
 * Review da PR #140:
 * - o balão aberto vai para o `body` por portal, em `position: fixed` sob o
 *   selo: dentro do `overflow-x-auto` da tabela ele era cortado na última
 *   linha e criava a barra de rolagem enquanto aberto;
 * - o `Escape` que fecha o balão para ali (`stopPropagation`): sem isso ele
 *   chegava ao atalho global da página (na Validação, `Escape` limpa o
 *   cupom). Com o balão já fechado, o `Escape` segue normalmente;
 * - o botão leva `data-row-passthrough`: é gatilho de tooltip, não ação, então
 *   o clique nele abre a linha da tabela como em qualquer outra célula.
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
  const [anchor, setAnchor] = useState<{ top: number; left: number }>({ top: 0, left: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)

  if (!hint) return <span className={`${BADGE} ${TONES[tone]}`}>{label}</span>

  const show = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect) setAnchor({ top: rect.bottom + 4, left: rect.left + rect.width / 2 })
    setDismissed(false)
    setOpen(true)
  }
  const hide = () => setOpen(false)
  const visible = open && !dismissed
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== 'Escape' || !visible) return
    event.stopPropagation()
    setDismissed(true)
  }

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
        ref={buttonRef}
        type="button"
        data-row-passthrough
        className={`${BADGE} ${TONES[tone]} cursor-default focus-visible:outline-2 focus-visible:outline-offset-2`}
        aria-describedby={hintId}
      >
        {label}
      </button>
      {visible ? (
        createPortal(
          <span
            id={hintId}
            role="tooltip"
            style={{ top: anchor.top, left: anchor.left }}
            className="pointer-events-none fixed z-50 w-max max-w-60 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold normal-case tracking-normal text-white shadow-lg"
          >
            {hint}
          </span>,
          document.body,
        )
      ) : (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
    </span>
  )
}
