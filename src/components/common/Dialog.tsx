import { useEffect, useRef, type ReactNode } from 'react'
import { useEscapeKey } from '../../hooks/use-escape-key'

interface DialogProps {
  title: string
  children: ReactNode
  actions: ReactNode
  onClose: () => void
  /** Falso quando um clique fora ou Esc não podem descartar o conteúdo (ex.: segredo exibido uma vez, requisição em voo). */
  dismissible?: boolean
}

const FOCUSABLE = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * Modal genérico: `role="dialog"`, foco preso no Tab, `Esc` e clique no fundo
 * fecham quando `dismissible`. O primeiro elemento focável recebe o foco ao
 * abrir e, ao fechar, o foco volta ao elemento que o tinha antes.
 *
 * Sem nada focável (ex.: todos os botões desabilitados com a requisição em
 * voo) o próprio painel (`tabIndex={-1}`) segura o foco. O Tab é tratado no
 * `document`, não no painel: um botão focado que fica desabilitado joga o
 * foco no `body`, e o Tab seguinte não passaria pelo painel.
 */
export function Dialog({
  title,
  children,
  actions,
  onClose,
  dismissible = true,
}: DialogProps) {
  const panel = useRef<HTMLDivElement>(null)
  useEscapeKey(onClose, dismissible)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE)
    if (first) first.focus()
    else panel.current?.focus()
    return () => {
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus()
    }
  }, [])

  useEffect(() => {
    const trapTab = (event: KeyboardEvent) => {
      const root = panel.current
      if (event.key !== 'Tab' || !root) return
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
      const active = document.activeElement
      if (items.length === 0) {
        event.preventDefault()
        root.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (!root.contains(active) || active === root) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', trapTab)
    return () => document.removeEventListener('keydown', trapTab)
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        data-testid="dialog-backdrop"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={dismissible ? onClose : undefined}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative outline-none w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200"
      >
        <h2 className="text-xl font-black tracking-tighter text-text-base">{title}</h2>
        <div className="mt-4 text-sm font-medium text-text-muted">{children}</div>
        <div className="mt-8 flex justify-end gap-3">{actions}</div>
      </div>
    </div>
  )
}
