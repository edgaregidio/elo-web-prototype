// Sem imports de propósito: o setup dos testes (`src/test/setup.ts`) o
// importa para zerar o estado entre testes, e trazer o resto do módulo de auth
// para lá carregaria os módulos reais antes dos `vi.mock` de cada arquivo.

export type ResendFeedback =
  | { kind: 'sent'; text: string }
  | { kind: 'error'; text: string }
  // A espera entre pedidos, sem retorno visível (ver `waitFeedback`).
  | { kind: 'wait'; text: string }
  | null

/**
 * O retorno guardado, com o endereço para onde o pedido foi (`target`): só
 * aparece enquanto ele ainda é o destino atual — uma troca pendente nova,
 * retirada ou confirmada muda o destino, e o "Link enviado para X" velho some.
 */
export type StoredResendFeedback =
  | { kind: 'sent'; text: string; target: string | null }
  | { kind: 'error'; text: string; target: string | null }
  | null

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
  feedback: StoredResendFeedback
  cooldownUntil: number | null
  pending: boolean
}

const IDLE: ResendState = { feedback: null, cooldownUntil: null, pending: false }
const states = new Map<string, ResendState>()
const cooldownTimers = new Map<string, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()
/**
 * A "sessão" da tela: sobe a cada `clearResendFeedbacks` (fim de sessão). O
 * pedido guarda a geração em que saiu; a resposta que chega depois de um
 * "Sair" é de outra geração e não escreve o "Link enviado para X" na próxima
 * sessão.
 */
let generation = 0

/** A geração atual (ver `generation`). */
export function resendGeneration(): number {
  return generation
}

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

/**
 * Fim da sessão na tela (logout, sessão encerrada): esquece os retornos —
 * o "Link enviado para X" é da sessão que acabou. As esperas ficam (a cota do
 * 429 é da conta, não da sessão).
 */
export function clearResendFeedbacks() {
  // Um pedido ainda em voo é da sessão que acabou: a resposta dele não
  // escreve retorno (ver `resendGeneration`).
  generation += 1
  let changed = false
  for (const [key, state] of states) {
    if (state.feedback === null) continue
    states.set(key, { ...state, feedback: null })
    changed = true
  }
  if (changed) for (const listener of listeners) listener()
}

/** Só para testes: esquece esperas e retornos de todas as contas. */
export function resetResendEmailVerificationStore() {
  for (const timer of cooldownTimers.values()) clearTimeout(timer)
  cooldownTimers.clear()
  states.clear()
  for (const listener of listeners) listener()
}
