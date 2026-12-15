import type { ReactNode } from 'react'

export function InfoRow({
  icon,
  label,
  value,
  describedBy,
}: {
  icon: ReactNode
  label: string
  value: string
  /** id de um texto que explica o valor (vira `aria-describedby` num `role="group"`). */
  describedBy?: string
}) {
  return (
    // Com `describedBy`, a linha vira um grupo nomeado pelo rótulo: um
    // `aria-describedby` num <div> genérico não é anunciado.
    <div
      role={describedBy ? 'group' : undefined}
      aria-label={describedBy ? label : undefined}
      aria-describedby={describedBy}
      className="flex items-center gap-3 rounded-2xl bg-page/50 border border-border/50 p-4 min-w-0"
    >
      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wider text-text-muted">{label}</p>
        <p className="text-sm font-semibold text-text-base truncate mt-1">{value}</p>
      </div>
    </div>
  )
}
