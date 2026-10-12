import { useMemo, useSyncExternalStore } from 'react'
import { temporaryDeadlineMs } from './password-state'
import type { User } from './types/user.types'

/** Maior atraso que `setTimeout` aceita (2^31 - 1 ms, ~24,8 dias). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * `nowMs` da PÁGINA toda — um único `setTimeout` agendado pro próximo
 * vencimento de senha temporária entre os usuários da página atual, nunca um
 * timer por linha (revisão da PR #119, achado 1: o `Date.now()` lido direto na
 * célula nunca recalculava, e o badge "Senha temporária" sobrevivia ao próprio
 * vencimento até o próximo fetch).
 *
 * Relógio LOCAL, sem acertar pelo servidor (PP-243): o vencimento de cada
 * linha é `receivedAtMs + temporaryPasswordExpiresInSeconds` (ver
 * `temporaryDeadlineMs`), também no relógio local, então a comparação
 * dispensa saber a hora do servidor.
 *
 * Mesmo padrão de `useExpiry` em `UserPasswordActions.tsx` (store pequeno por
 * `useSyncExternalStore`, não um `useEffect` com `setState` direto no corpo —
 * a regra de pureza dos hooks proíbe `Date.now()` em render/`useMemo` e
 * `setState` síncrono dentro de um efeito puro) — adaptado de "um vencimento"
 * para "o menor de vários", já que aqui há uma página de usuários.
 *
 * `null` só antes do primeiro tique (o `subscribe` lê a hora na montagem).
 *
 * `users` e `receivedAtMs` bastam como dependências: o TanStack Query não
 * reaproveita o array de uma resposta pra outra (sem `structuralSharing`
 * configurado), e `receivedAtMs` é o `dataUpdatedAt` da mesma consulta.
 */
export function usePageNowMs(users: readonly User[], receivedAtMs: number): number | null {
  // Só os prazos das temporárias ainda em contagem, sem filtrar por "futuro"
  // ainda — isso pede `Date.now()`, impuro, e só pode rodar em `subscribe`.
  const deadlines = useMemo(
    () =>
      users
        .filter((u) => u.mustChangePassword && u.temporaryPasswordExpiresAt)
        .map((u) => u.temporaryPasswordExpiresInSeconds)
        .filter((seconds): seconds is number => typeof seconds === 'number' && seconds > 0)
        .map((seconds) => temporaryDeadlineMs(seconds, receivedAtMs)),
    [users, receivedAtMs],
  )

  const store = useMemo(() => {
    // Objeto mutável (e não `let`): o valor guardado muda fora do render.
    const cache: { value: number | null } = { value: null }
    const get = () => cache.value
    const subscribe = (onChange: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const refresh = () => {
        const now = Date.now()
        if (now !== cache.value) {
          cache.value = now
          onChange()
        }
        clearTimeout(timer)
        const future = deadlines.filter((deadline) => deadline > now)
        if (future.length === 0) return
        // +1ms: o critério de `passwordState` é `deadline > nowMs`, estritamente
        // maior — disparar exatamente em `deadline` ainda leria como "não venceu".
        const remaining = Math.min(...future) - now + 1
        timer = setTimeout(refresh, Math.min(remaining, MAX_TIMEOUT_MS))
      }
      refresh()
      return () => clearTimeout(timer)
    }
    return { get, subscribe }
  }, [deadlines])

  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
