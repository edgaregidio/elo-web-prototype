// Sem imports de propósito: o setup dos testes (`src/test/setup.ts`) o
// importa para zerar o estado entre testes, e trazer o resto do módulo de auth
// para lá carregaria os módulos reais antes dos `vi.mock` de cada arquivo.

export type ResendFeedback = { kind: 'sent'; text: string } | { kind: 'error'; text: string } | null

/**
 * O estado do reenvio — a espera entre pedidos, o retorno e o pedido em voo —
 * é UM por conta, não um por botão: em `/conta`, com uma troca pendente, há
 * dois botões na tela (o aviso do topo e o de `PendingEmailNotice`). Cada um
 * com a sua espera, o segundo clique pediria outro link (que invalida o
 * primeiro) e gastaria a cota do 429 sem que nenhum dos dois soubesse. Fica
 * fora do React (um store de módulo, por `user.id`) e é lido com
 * `useSyncExternalStore`.
 */
interface ResendState {
  feedback: ResendFeedback
  cooldownUntil: number | null
  pending: boolean
}

const IDLE: ResendState = { feedback: null, cooldownUntil: null, pending: false }
const states = new Map<string, ResendState>()
const cooldownTimers = new Map<string, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()

export function readState(key: string): ResendState {
  return states.get(key) ?? IDLE
}

export function patchState(key: string, patch: Partial<ResendState>) {
  states.set(key, { ...readState(key), ...patch })
  if ('cooldownUntil' in patch) {
    // O botão volta sozinho quando a espera acaba — um relógio só por conta.
    const previous = cooldownTimers.get(key)
    if (previous !== undefined) clearTimeout(previous)
    cooldownTimers.delete(key)
    const until = patch.cooldownUntil
    if (until != null) {
      cooldownTimers.set(
        key,
        setTimeout(
          () => {
            cooldownTimers.delete(key)
            patchState(key, { cooldownUntil: null })
          },
          Math.max(0, until - Date.now()),
        ),
      )
    }
  }
  for (const listener of listeners) listener()
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Só para testes: esquece esperas e retornos de todas as contas. */
export function resetResendEmailVerificationStore() {
  for (const timer of cooldownTimers.values()) clearTimeout(timer)
  cooldownTimers.clear()
  states.clear()
  for (const listener of listeners) listener()
}
