import type { ReplayAccepted } from './types/sync-ops.types'

/**
 * O último reenvio aceito nesta aba (PP-344). Conveniência: sair da tela com o
 * POST em voo, ou recarregar, não pode perder o único handle do job — sem ele
 * o operador não acompanha e tende a reenviar. `sessionStorage` (por aba) e
 * sempre em try/catch: armazenamento bloqueado só desliga a conveniência.
 */
const KEY = 'pp344.tse-replay.last-accepted'

export function readLastReplay(): ReplayAccepted | null {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<ReplayAccepted>
    return typeof value.jobId === 'string' &&
      typeof value.resource === 'string' &&
      typeof value.requested === 'number' &&
      typeof value.estimated === 'number'
      ? (value as ReplayAccepted)
      : null
  } catch {
    return null
  }
}

export function writeLastReplay(accepted: ReplayAccepted): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(accepted))
  } catch {
    // armazenamento indisponível: a tela segue sem a conveniência
  }
}

export function clearLastReplay(): void {
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    // idem
  }
}
