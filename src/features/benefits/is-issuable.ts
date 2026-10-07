import type { Benefit } from './types/benefit.types'
import { valueOptionsOf } from './value-options'

/**
 * Um benefício contra o qual a API aceita emitir.
 *
 * As duas condições são recusas que o backend já faz:
 *
 *     sem establishment      422 SEGMENT_NOT_ISSUABLE   (ADR-0003)
 *     sem nenhum valor       dado legado — lista vazia; a API recusa a emissão
 *
 * A escolha do valor entre vários é da tela de emissão: a API responde
 * `VOUCHER_VALUE_REQUIRED` (vários, nenhum informado) ou
 * `VOUCHER_VALUE_NOT_ALLOWED` (valor fora da lista).
 *
 * Mora num módulo em vez de dentro do `.filter()` da página porque é uma regra
 * do domínio, não da tela.
 *
 * O que ele NÃO é: um filtro de catálogo. Um benefício sem valor continua
 * sendo uma linha legítima e deve aparecer na listagem de benefícios.
 *
 * Resposta antiga, só com `valueTierCents`, vale como lista de um valor.
 */
export function isIssuable(
  benefit: Partial<Pick<Benefit, 'valueOptionsCents' | 'valueTierCents'>> &
    Pick<Benefit, 'establishment' | 'establishmentId'>,
): boolean {
  const hasEstablishment = Boolean(benefit.establishment || benefit.establishmentId)
  const hasValue = valueOptionsOf(benefit).length > 0

  return hasEstablishment && hasValue
}
