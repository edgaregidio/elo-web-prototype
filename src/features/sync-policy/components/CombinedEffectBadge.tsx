import type { CombinedEffect } from '../sync-effect'
import { combinedEffectText } from '../effect-text'

const TONE: Record<CombinedEffect['kind'], { badge: string; dot: string }> = {
  syncs: {
    badge:
      'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  blocked: {
    badge:
      'border-red-500/25 bg-red-500/10 text-red-700 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300',
    dot: 'bg-red-500 dark:bg-red-400',
  },
  unknown: {
    badge: 'border-border bg-card text-text-muted',
    dot: 'bg-text-muted',
  },
}

export function CombinedEffectBadge({ effect }: { effect: CombinedEffect }) {
  const style = TONE[effect.kind]
  return (
    <span
      data-effect={effect.kind === 'blocked' ? effect.by : effect.kind}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-snug ${style.badge}`}
    >
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${style.dot}`} />
      <span>{combinedEffectText(effect)}</span>
    </span>
  )
}
