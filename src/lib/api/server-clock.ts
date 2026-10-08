import { useSyncExternalStore } from 'react'

/**
 * Diferença entre o relógio do servidor e o do navegador. Validades que vêm
 * da API (ex.: `temporaryPasswordExpiresAt`) não podem ser comparadas com o
 * `Date.now()` do cliente: estações de atendimento com o relógio adiantado ou
 * atrasado diriam "expirada" logo após gerar, ou "válida" depois de vencer.
 *
 * Fonte única: o cabeçalho `Date` das respostas (o voucher-api o expõe por
 * CORS). Só conta resposta que com certeza veio do servidor agora — `ok` e de
 * requisição que nenhum cache HTTP responde (método diferente de GET, ou GET
 * com `cache: 'no-store'`): um GET servido do cache traria o `Date` de quando
 * foi guardado. O `Date` tem resolução de 1 s (truncado): soma-se meio
 * segundo para ficar no meio do intervalo.
 *
 * Enquanto nenhuma resposta serviu, o offset é `null`: quem depende dele não
 * afirma nada que dependa do relógio.
 */
let offsetMs: number | null = null
const listeners = new Set<() => void>()

/** Mudanças menores que isto são ignoradas (o `Date` só tem 1 s de resolução). */
const NOTIFY_THRESHOLD_MS = 1000

/** Registra um instante do servidor observado em `receivedAt` (relógio local). */
export function recordServerTime(serverMs: number, receivedAt: number = Date.now()): void {
  if (!Number.isFinite(serverMs)) return
  const next = serverMs - receivedAt
  // Só troca o valor quando a mudança passa do limiar: o snapshot lido pelo
  // useSyncExternalStore e a notificação andam juntos.
  if (offsetMs !== null && Math.abs(next - offsetMs) < NOTIFY_THRESHOLD_MS) return
  offsetMs = next
  listeners.forEach((listener) => listener())
}

/** Registra o cabeçalho HTTP `Date` de uma resposta (ignora ausente ou inválido). */
export function recordServerDate(header: string | null | undefined, receivedAt?: number): void {
  if (!header) return
  const serverMs = Date.parse(header)
  if (!Number.isFinite(serverMs)) return
  recordServerTime(serverMs + 500, receivedAt)
}

/** Quanto somar ao `Date.now()` local para obter o horário do servidor; `null` se desconhecido. */
export function serverClockOffset(): number | null {
  return offsetMs
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** O offset como estado React: re-renderiza quando ele passa a ser conhecido ou muda. */
export function useServerClockOffset(): number | null {
  return useSyncExternalStore(subscribe, serverClockOffset, serverClockOffset)
}

/** Só para testes: volta ao estado "desconhecido". */
export function resetServerClock(): void {
  offsetMs = null
  listeners.forEach((listener) => listener())
}
