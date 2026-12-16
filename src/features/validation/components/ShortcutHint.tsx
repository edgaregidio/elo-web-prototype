import type { ReactNode } from 'react'

/** Dica dos atalhos da etapa, ao lado dos botões (PP-670). */
export function ShortcutHint({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-medium text-text-muted" data-testid="shortcut-hint">
      {children}
    </p>
  )
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-bold text-text-base">
      {children}
    </kbd>
  )
}
