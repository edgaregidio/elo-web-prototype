/**
 * Diferença entre o relógio do servidor e o do navegador. Validades que vêm
 * da API (ex.: `temporaryPasswordExpiresAt`) não podem ser comparadas com o
 * `Date.now()` do cliente: estações de atendimento com o relógio adiantado ou
 * atrasado diriam "expirada" logo após gerar, ou "válida" depois de vencer.
 *
 * Duas fontes alimentam a diferença:
 * - o cabeçalho `Date` das respostas, quando o navegador pode lê-lo (mesma
 *   origem, ou a API o expondo em `Access-Control-Expose-Headers`);
 * - um instante do servidor conhecido por contrato (ex.: a senha temporária
 *   recém-gerada vence exatamente 2 h depois do instante da geração).
 *
 * Enquanto nenhuma chegou, `serverClockOffset()` é `null`: quem depende dela
 * não deve afirmar nada que dependa do relógio.
 */
let offsetMs: number | null = null

/** Registra um instante do servidor observado agora (`receivedAt`, relógio local). */
export function recordServerTime(serverMs: number, receivedAt: number = Date.now()): void {
  if (!Number.isFinite(serverMs)) return
  offsetMs = serverMs - receivedAt
}

/** Registra o cabeçalho HTTP `Date` de uma resposta (ignora ausente ou inválido). */
export function recordServerDate(header: string | null | undefined, receivedAt?: number): void {
  if (!header) return
  recordServerTime(Date.parse(header), receivedAt)
}

/** Quanto somar ao `Date.now()` local para obter o horário do servidor; `null` se desconhecido. */
export function serverClockOffset(): number | null {
  return offsetMs
}

/** Só para testes: volta ao estado "desconhecido". */
export function resetServerClock(): void {
  offsetMs = null
}
