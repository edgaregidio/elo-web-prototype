/** O parâmetro que escolhe, entre os extratos do mês, o de uma sala (PP-198). */
export const STATEMENT_ID_PARAM = 'extrato'

/**
 * O endereço da página do extrato de um parceiro num mês (PP-59). A rota é
 * por parceiro e mês, nunca pelo id do extrato: trocar de mês é só navegar, e
 * um mês sem extrato também tem endereço.
 *
 * Com o extrato por sala (PP-197) um mês pode ter vários: `statementId`
 * escolhe qual, em `?extrato=` — não `?sala=`, que é o parâmetro do contexto
 * de trabalho do cabeçalho (PP-98). Sem ele, a página abre o primeiro e lista
 * os outros.
 */
export function statementPagePath(
  establishmentId: string,
  period: string,
  statementId?: string,
): string {
  const path = `/financeiro/extratos/${establishmentId}/${period}`
  return statementId ? `${path}?${STATEMENT_ID_PARAM}=${encodeURIComponent(statementId)}` : path
}
