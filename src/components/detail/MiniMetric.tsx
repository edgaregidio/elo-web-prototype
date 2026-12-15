import type { ReactNode } from 'react'

export function MiniMetric({
  label,
  value,
  highlight = false,
  className = '',
}: {
  label: string
  /** Texto, ou um nó (ex.: valor com botão de copiar). */
  value: ReactNode
  highlight?: boolean
  /** Classes extras do contêiner (ex.: `col-span-2` num grid de duas colunas). */
  className?: string
}) {
  return (
    <div
      className={`rounded-2xl border p-3 ${
        highlight ? 'border-primary bg-primary/5' : 'border-border/50 bg-page/50'
      } ${className}`.trim()}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-text-muted">{label}</p>
      <p className="text-sm font-semibold text-text-base mt-1">{value}</p>
    </div>
  )
}
