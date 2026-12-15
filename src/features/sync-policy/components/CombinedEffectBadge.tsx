import type { CombinedEffect } from '../sync-effect'
import { combinedEffectText } from '../effect-text'

const TONE: Record<CombinedEffect['kind'], string> = {
  syncs: 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300',
  blocked: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
  unknown: 'border-border bg-input/40 text-text-muted',
}

export function CombinedEffectBadge({ effect }: { effect: CombinedEffect }) {
  return (
    <span
      data-effect={effect.kind === 'blocked' ? effect.by : effect.kind}
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${TONE[effect.kind]}`}
    >
      {combinedEffectText(effect)}
    </span>
  )
}
