import { useEffect, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import {
  Dialog as HeadlessDialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
} from '@headlessui/react'

interface DialogProps {
  title: string
  children: ReactNode
  actions: ReactNode
  onClose: () => void
  /**
   * Falso quando um clique fora ou Esc não podem descartar o conteúdo (ex.:
   * segredo exibido uma vez, requisição em voo).
   */
  dismissible?: boolean
  /**
   * Para onde vai o foco ao fechar quando o gatilho não pode recebê-lo (ex.:
   * ficou desabilitado ou saiu da tela) — sem isto o foco cairia no `body` e
   * o usuário de teclado/leitor de tela perderia a posição.
   */
  returnFocusFallback?: RefObject<HTMLElement | null>
}

const noop = () => {}

/**
 * Modal genérico sobre o `Dialog` do Headless UI, que já entrega o foco preso
 * (inclusive com todos os botões desabilitados), o `Esc`, o clique fora, o
 * `aria-labelledby`, o travamento do scroll do `body`, o `inert` no resto da
 * página e a devolução do foco ao gatilho. Aqui ficam só o visual e o
 * `dismissible` (o `onClose` vira no-op quando falso).
 */
export function Dialog({
  title,
  children,
  actions,
  onClose,
  dismissible = true,
  returnFocusFallback,
}: DialogProps) {
  // Só roda ao desmontar (o `RefObject` é estável entre renders).
  useEffect(
    () => () => {
      // O Headless UI devolve o foco ao gatilho depois da desmontagem; se ele
      // não aceitou (desabilitado, fora do DOM), o foco ficou no `body`. Só
      // depois do frame, e só sem outro diálogo aberto: com um modal novo por
      // cima, o fallback focaria um título inerte atrás dele.
      window.requestAnimationFrame(() => {
        const target = returnFocusFallback?.current
        const otherDialogOpen =
          document.querySelector('[role="dialog"][aria-modal="true"]') !== null
        if (target && !otherDialogOpen && document.activeElement === document.body) {
          target.focus()
        }
      })
    },
    [returnFocusFallback],
  )

  return (
    <HeadlessDialog
      open
      onClose={dismissible ? onClose : noop}
      // Não descartável: o Headless UI ainda trataria o Esc (tira o foco do
      // elemento ativo antes de chamar o `onClose`), e o foco sairia do modal.
      // O Esc para aqui, antes de chegar ao listener dele na `window`.
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (!dismissible && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
      className="relative z-50"
    >
      <DialogBackdrop
        data-testid="dialog-backdrop"
        className="fixed inset-0 bg-black/60 backdrop-blur-sm"
      />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel
          tabIndex={-1}
          className="relative outline-none w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200"
        >
          <DialogTitle as="h2" className="text-lg font-semibold tracking-tight text-text-base">
            {title}
          </DialogTitle>
          <div className="mt-4 text-sm font-normal text-text-muted">{children}</div>
          <div className="mt-8 flex justify-end gap-3">{actions}</div>
        </DialogPanel>
      </div>
    </HeadlessDialog>
  )
}
