import type { EffectiveSyncPolicy } from '../companies/types/company.types'
import type { BadgeTone } from '../../components/list/StatusBadge'
import { formatSyncFrom } from '../sync-policy/sync-from'

/**
 * Tom e rótulo pro chip de política efetiva. `status` já vem resolvido pela
 * API (`EffectiveSyncPolicy`), nunca recalculado aqui — este arquivo só
 * escolhe como mostrar o que a API decidiu, igual ao chip "Sincronizado do
 * TSE" que `PartnerSettingsPanel` já usa pra outra coisa.
 */
export function policyStatusBadge(policy: EffectiveSyncPolicy): { tone: BadgeTone; label: string } {
  switch (policy.status) {
    case 'ACTIVE':
      return {
        tone: 'green',
        // `syncFrom` é meia-noite de São Paulo: formatada nesse fuso, como no
        // editor da política — nunca no do navegador (UTC-4/-5 via a véspera).
        // Data ilegível: `Intl.DateTimeFormat#format` lança RangeError, e o
        // chip derrubaria a árvore inteira — melhor "Ativa" sem a data.
        label:
          policy.syncFrom && !isNaN(new Date(policy.syncFrom).getTime())
            ? `Ativa desde ${formatSyncFrom(policy.syncFrom)}`
            : 'Ativa',
      }
    case 'PAUSED':
      return { tone: 'amber', label: 'Pausada' }
    case 'INACTIVE':
      return { tone: 'slate', label: 'Inativa' }
    default:
      // A API documenta só os três status acima; um quarto valor aparece
      // como está, em vez de um rótulo inventado que mentiria sobre ele.
      return { tone: 'slate', label: policy.status }
  }
}
