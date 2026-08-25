import type { Benefit } from './types/benefit.types'

/**
 * Um benefício contra o qual a API aceita emitir.
 *
 * As duas condições são recusas que o backend já faz, com código próprio:
 *
 *     sem establishment      422 SEGMENT_NOT_ISSUABLE   (ADR-0003)
 *     sem valor próprio      422 BENEFIT_NOT_PRICED
 *
 * Oferecer qualquer um dos dois numa tela de emissão é oferecer um erro. Mora
 * num módulo em vez de dentro do `.filter()` da página porque é uma regra do
 * domínio, não da tela — e porque é a única forma de testá-la neste repo, onde
 * páginas não têm teste.
 *
 * O que ele NÃO é: um filtro de catálogo. Um benefício sem valor próprio
 * continua sendo uma linha legítima e deve aparecer na listagem de benefícios,
 * marcada. `null` ali significa que o valor mora em outro lugar — para o
 * catálogo espelhado do TSE, na linha do presente e não no tipo dele.
 */
export function isIssuable(
  benefit: Pick<Benefit, 'valueTierCents' | 'establishment' | 'establishmentId'>,
): boolean {
  const hasEstablishment = Boolean(benefit.establishment || benefit.establishmentId)
  const hasOwnValue =
    benefit.valueTierCents !== null && benefit.valueTierCents !== undefined

  return hasEstablishment && hasOwnValue
}
