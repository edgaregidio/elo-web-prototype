import { useEffect, useRef, type ReactNode } from 'react'
import { useEscapeKey } from '../../../hooks/use-escape-key'

interface PasswordDialogProps {
  title: string
  children: ReactNode
  actions: ReactNode
  onClose: () => void
  /** Falso no modal que mostra a senha: um clique fora não pode descartá-la. */
  dismissible?: boolean
}

const FOCUSABLE = 'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])'

/**
 * Modal das ações de senha: `role="dialog"`, foco preso no Tab, `Esc` fecha
 * quando `dismissible`. O primeiro elemento focável recebe o foco ao abrir.
 */
export function PasswordDialog({
  title,
  children,
  actions,
  onClose,
  dismissible = true,
}: PasswordDialogProps) {
  const panel = useRef<HTMLDivElement>(null)
  useEscapeKey(onClose, dismissible)

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }, [])

  const trapTab = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab' || !panel.current) return
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        data-testid="password-dialog-backdrop"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={dismissible ? onClose : undefined}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={trapTab}
        className="relative w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200"
      >
        <h2 className="text-xl font-black tracking-tighter text-text-base">{title}</h2>
        <div className="mt-4 text-sm font-medium text-text-muted">{children}</div>
        <div className="mt-8 flex justify-end gap-3">{actions}</div>
      </div>
    </div>
  )
}
