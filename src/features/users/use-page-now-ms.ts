import { useMemo, useSyncExternalStore } from 'react'
import type { User } from './types/user.types'

/** Maior atraso que `setTimeout` aceita (2^31 - 1 ms, ~24,8 dias). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * `nowMs` da PÁGINA toda — um único `setTimeout` agendado pro próximo
 * vencimento de `temporaryPasswordExpiresAt` entre os usuários da página
 * atual, nunca um timer por linha (revisão da PR #119, achado 1: o
 * `Date.now()` lido direto na célula nunca recalculava, e o badge "Senha
 * temporária" sobrevivia ao próprio vencimento até o próximo fetch).
 *
 * Mesmo padrão de `useExpiry` em `UserPasswordActions.tsx` (store pequeno
 * por `useSyncExternalStore`, não um `useEffect` com `setState` direto no
 * corpo — a regra de pureza dos hooks proíbe `Date.now()` em render/`useMemo`
 * e `setState` síncrono dentro de um efeito puro) — adaptado de "um
 * `expiresAt`" para "o menor de vários", já que aqui há uma página de
 * usuários, não uma linha só.
 *
 * `null` enquanto o relógio do servidor é desconhecido — ver a guarda em
 * `passwordState`, que só exige `nowMs` quando a resposta de fato depende
 * dele.
 *
 * `users` basta como dependência: o TanStack Query não reaproveita o array
 * de uma resposta pra outra (sem `structuralSharing` configurado), então
 * uma nova página ou um refetch já trocam a referência — não precisa de um
 * `dataUpdatedAt` à parte só para isso.
 */
export function usePageNowMs(
  clockOffset: number | null,
  users: readonly User[],
): number | null {
  // Só os timestamps VÁLIDOS, sem filtrar por "futuro" ainda — isso pede
  // `Date.now()`, impuro, e só pode rodar dentro de `subscribe` (abaixo).
  const validExpiries = useMemo(
    () =>
      users
        .map((u) =>
          u.temporaryPasswordExpiresAt ? new Date(u.temporaryPasswordExpiresAt).getTime() : NaN,
        )
        .filter((expiresMs) => Number.isFinite(expiresMs)),
    [users],
  )

  const store = useMemo(() => {
    // Objeto mutável (e não `let`): o valor guardado muda fora do render.
    const cache: { value: number | null } = { value: null }
    const get = () => cache.value
    const subscribe = (onChange: () => void) => {
      if (clockOffset === null) return () => {}
      let timer: ReturnType<typeof setTimeout> | undefined
      const refresh = () => {
        const now = Date.now() + clockOffset
        if (now !== cache.value) {
          cache.value = now
          onChange()
        }
        clearTimeout(timer)
        const future = validExpiries.filter((expiresMs) => expiresMs > now)
        if (future.length === 0) return
        // +1ms: o critério de `passwordState` é `expiresMs > nowMs`, estritamente
        // maior — disparar exatamente em `expiresMs` ainda leria como "não venceu".
        const remaining = Math.min(...future) - now + 1
        timer = setTimeout(refresh, Math.min(remaining, MAX_TIMEOUT_MS))
      }
      refresh()
      return () => clearTimeout(timer)
    }
    return { get, subscribe }
  }, [clockOffset, validExpiries])

  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
