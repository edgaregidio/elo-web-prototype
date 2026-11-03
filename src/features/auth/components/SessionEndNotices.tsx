import { X } from 'lucide-react'
import { sessionEndNoticeTitle } from '../session-end-notices'
import type { SessionEndNotice } from '../storage/token-store'

interface SessionEndNoticesProps {
  /** O aviso que o `AuthProvider` decidiu agora (`sessionNotice`): vai primeiro. */
  current: string | null
  onDismissCurrent: () => void
  /** Os avisos da fila, já retirados dela (`useSessionEndNoticeQueue`). */
  queued: SessionEndNotice[]
  onDismissQueued: (message: string) => void
  /** A restauração falhou por motivo transitório: o aviso atual oferece "Tentar de novo". */
  restoreFailed: boolean
  onRetry: () => void
}

/**
 * A lista de avisos de fim de sessão do `/login`: o aviso atual do provider
 * primeiro e, depois, os da fila na ordem em que chegaram, sem repetir o
 * texto do atual. Cada um com título, texto e o próprio "fechar".
 */
export function SessionEndNotices({
  current,
  onDismissCurrent,
  queued,
  onDismissQueued,
  restoreFailed,
  onRetry,
}: SessionEndNoticesProps) {
  const items = [
    ...(current
      ? [{ title: sessionEndNoticeTitle(current), message: current, isCurrent: true }]
      : []),
    ...queued
      .filter((n) => n.message !== current)
      .map((n) => ({ title: n.title, message: n.message, isCurrent: false })),
  ]
  if (items.length === 0) return null

  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => (
        <div
          key={item.message}
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm font-semibold text-amber-700"
        >
          <div className="min-w-0 flex-1">
            <p className="font-bold">{item.title}</p>
            <p>{item.message}</p>
            {item.isCurrent && restoreFailed && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-3 block cursor-pointer rounded-lg border border-amber-600/40 px-4 py-2 font-bold text-amber-800 hover:bg-amber-500/10"
              >
                Tentar de novo
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label={`Fechar aviso: ${item.title}`}
            onClick={() => {
              if (item.isCurrent) onDismissCurrent()
              // O aviso atual pode ter um igual na fila: sai junto.
              onDismissQueued(item.message)
            }}
            className="cursor-pointer rounded-lg p-1 hover:bg-amber-200/60"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
