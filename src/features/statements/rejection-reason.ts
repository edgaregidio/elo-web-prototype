/**
 * Limite do motivo da rejeição de extrato (PP-471).
 *
 * Espelha `STATEMENT_REJECTION_REASON_MAX_LENGTH` da voucher-api, aplicado a
 * `reason` por `MaxStatementRejectionReasonLength` em `TransitionStatementDto`
 * (`PATCH /statements/{id}`) e `BatchTransitionStatementDto`
 * (`POST /statements/transitions`). Acima disso a API responde 400 de
 * validação, sem `code`. Mudou lá, muda aqui.
 */
export const STATEMENT_REJECTION_REASON_MAX_LENGTH = 1000

/**
 * O motivo como ele SAI para a API: sem os espaços das pontas — o mesmo corte
 * que o servidor faz antes de gravar.
 */
export function normalizeRejectionReason(reason: string): string {
  return reason.trim()
}

/**
 * Se o motivo pode ser enviado: não vazio depois do corte e dentro do limite.
 *
 * O limite é conferido no valor CORTADO, que é o que a API valida. O campo
 * limita o valor digitado (sempre maior ou igual ao cortado), então na prática
 * a segunda condição só falha se alguém preencher o estado por fora do campo —
 * fica aqui para que o botão nunca habilite um pedido que a API recusaria.
 *
 * Os dois lados contam unidades UTF-16 (`String.length`, como o `maxLength` do
 * navegador): a API mede `reason.trim().length` num validador próprio — NÃO o
 * `@MaxLength` do class-validator, que não apara. O campo limita o texto cru,
 * que nunca é menor que o aparado: o cliente é no máximo mais estrito, nunca
 * mais frouxo.
 */
export function isRejectionReasonSendable(reason: string): boolean {
  const normalized = normalizeRejectionReason(reason)
  return normalized.length > 0 && normalized.length <= STATEMENT_REJECTION_REASON_MAX_LENGTH
}
