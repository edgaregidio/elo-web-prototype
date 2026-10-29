/**
 * Textos de restrição da área do parceiro (PP-576, PP-645). Ficam fora dos
 * componentes por causa de `react-refresh/only-export-components`, e para que a
 * revisão de produto os ajuste num lugar só.
 *
 * **Pendente de revisão de produto** (PP-645): os dois textos abaixo são os do
 * App (`ATTACH_REQUIRES_ADMIN`) e os do card; não foram aprovados por produto.
 * Ajuste aqui — e os rótulos dos 8 estados em `STATEMENT_STATUS_LABELS` — conforme
 * o retorno.
 */

/** `PENDING_ATTACHMENT`/`REJECTED` sem `canAttachFilesToGav`. */
export const ATTACH_REQUIRES_ADMIN =
  'O envio da nota fiscal é feito pelo administrador do estabelecimento.'

/** No lugar dos valores do extrato sem `canViewMonthlyHistory`. */
export const TOTALS_REQUIRE_ADMIN =
  'Os valores deste extrato ficam disponíveis para o administrador do estabelecimento.'
