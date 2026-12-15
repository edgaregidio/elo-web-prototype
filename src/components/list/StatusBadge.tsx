import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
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

const BADGE = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border'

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
 * - o `Escape` fecha o balão aberto com o foco em qualquer lugar; com o foco
 *   NO selo ele para ali (`stopPropagation` na captura), senão chegava ao
 *   atalho global da página (na Validação, `Escape` limpa o cupom). Com o
 *   foco em outro lugar, ou com o balão já fechado, segue normalmente;
 * - o botão leva `data-row-passthrough`: é gatilho de tooltip, não ação, então
 *   o clique do ponteiro nele abre a linha da tabela como em qualquer outra
 *   célula; Enter/Espaço não (não navega quem só quer ouvir a descrição);
 * - a posição é fixa, então rolar ou redimensionar a reposiciona sob o selo
 *   (fechar ali fechava o balão aberto pelo Tab, que rola a tela até o foco);
 * - hover e foco abrem cada um por si: aberto pelo foco do teclado, o
 *   ponteiro que passa e sai não fecha o balão; o foco de um clique não abre.
 * Selo sem dica é um `<span>` sem estado nenhum: os hooks ficam em
 * `HintedBadge`, só nos selos que precisam deles.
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
  if (!hint) return <span className={`${BADGE} ${TONES[tone]}`}>{label}</span>
  return <HintedBadge tone={tone} label={label} hint={hint} />
}

function HintedBadge({ tone, label, hint }: { tone: BadgeTone; label: string; hint: string }) {
  const hintId = useId()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [anchor, setAnchor] = useState<{ top: number; left: number }>({ top: 0, left: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Foco que nasce de um clique do ponteiro não abre "pelo foco": senão o
  // balão ficava preso aberto depois que o ponteiro saía.
  const pointerDown = useRef(false)
  const visible = (hovered || focused) && !dismissed

  const place = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const top = rect.bottom + 4
    const left = rect.left + rect.width / 2
    // Rolagem dispara muitas vezes: sem mudança, sem novo render.
    setAnchor((prev) => (prev.top === top && prev.left === left ? prev : { top, left }))
  }

  useEffect(() => {
    if (!visible) return
    // Escape fecha o balão aberto, esteja o foco onde estiver (aberto pelo
    // hover, o foco pode estar na busca), na captura da `window`, antes dos
    // atalhos globais da página.
    // Só engole o Escape quando o foco está no próprio selo; com o foco em
    // outro lugar (um listbox aberto, a busca), o Escape também é de quem tem
    // o foco e segue adiante.
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (buttonRef.current && buttonRef.current === document.activeElement) {
        event.stopPropagation()
      }
      setDismissed(true)
    }
    window.addEventListener('keydown', onEscape, true)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('keydown', onEscape, true)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [visible])

  const open = (set: (v: boolean) => void) => () => {
    place()
    setDismissed(false)
    set(true)
  }
  // Enter/Espaço disparam `click` com `detail === 0`: o selo não tem ação
  // própria, então pelo teclado o clique não sobe para a linha da tabela
  // (que navegaria). O clique do ponteiro segue para ela (`data-row-passthrough`).
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) event.stopPropagation()
  }

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={open(setHovered)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => {
        if (!pointerDown.current) open(setFocused)()
      }}
      onMouseDown={() => {
        // O foco do clique chega na mesma tarefa do mousedown; a marca só vale
        // para ele. Zerar no mouseup falhava quando o botão era solto fora do
        // selo (o wrapper nunca via o mouseup) e prendia a marca.
        pointerDown.current = true
        setTimeout(() => {
          pointerDown.current = false
        }, 0)
      }}
      onBlur={() => setFocused(false)}
    >
      <button
        ref={buttonRef}
        type="button"
        data-row-passthrough
        onClick={onClick}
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
