/**
 * PP-752: com `structureFiltered`, a API não leu o extrato — somou ao vivo o
 * consumo dos vouchers que a conta vê, sem as exceções (que não têm empresa
 * nem sala). Vale para Repasse por parceiro e Pendências.
 */
export const STRUCTURE_FILTERED_NOTE =
  'Com o seu recorte de empresa/sala, o valor é só o consumo dos vouchers que você vê, sem as exceções do extrato.'
