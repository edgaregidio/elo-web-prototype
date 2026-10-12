import { formatSyncFrom } from './sync-from'
import type { BlockedBy, CombinedEffect } from './sync-effect'

const BLOCKED_TEXT: Record<BlockedBy, string> = {
  'policy-missing': 'Não sincroniza: falta política',
  'policy-off': 'Não sincroniza: política parada',
  'policy-not-listed': 'Não sincroniza: a empresa lista unidades e esta não tem política própria',
  'global-filter': 'Não sincroniza: fora do filtro global',
  both: 'Não sincroniza: sem política ativa e fora do filtro global',
}

const since = (iso: string | null) => (iso ? ` desde ${formatSyncFrom(iso)}` : '')

/** O texto do efeito combinado filtro global × política (PP-345, R3.7). */
export function combinedEffectText(effect: CombinedEffect): string {
  switch (effect.kind) {
    case 'syncs':
      return effect.partial
        ? `Sincroniza${since(effect.since)} — só as unidades do filtro global (o PJ não é alcançado)`
        : `Sincroniza${since(effect.since)}`
    case 'blocked':
      return BLOCKED_TEXT[effect.by]
    case 'unknown':
      return `Política ativa${since(effect.since)}; o filtro global não pôde ser conferido`
  }
}
