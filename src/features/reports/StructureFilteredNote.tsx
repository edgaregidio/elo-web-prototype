/**
 * PP-752: com `structureFiltered`, a API não leu o extrato — somou ao vivo o
 * consumo dos vouchers que a conta vê, sem as exceções (que não têm empresa
 * nem sala). Vale para Repasse por parceiro, Pendências e o aging do Início.
 */
export const STRUCTURE_FILTERED_NOTE =
  'Pelo vínculo da sua conta a empresas/salas, o valor é só o consumo dos vouchers que você vê, sem as exceções do extrato.'

/** O aviso de `structureFiltered`, igual em todas as telas que leem payouts/aging. */
export function StructureFilteredNote({ show }: { show: boolean | undefined }) {
  if (!show) return null
  return <p className="text-xs font-bold text-text-muted">{STRUCTURE_FILTERED_NOTE}</p>
}
