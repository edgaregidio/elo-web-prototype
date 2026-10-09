import { listStatements } from '../statements/api/statements-api'
import type { ListStatementsParams, StatementListItem } from '../statements/types/statement.types'

const STATEMENTS_PAGE_LIMIT = 200
const STATEMENTS_CAP = 1000

export type LoadedStatements = { items: StatementListItem[]; total: number }

/**
 * Pagina `listStatements` (mesmos filtros) até trazer tudo, com teto de
 * segurança — nenhum bloco que soma/aging/pendências sobre a lista inteira
 * pode truncar em silêncio nos 200 primeiros (o limite de uma página).
 */
export async function fetchAllStatements(params: ListStatementsParams): Promise<LoadedStatements> {
  const items: StatementListItem[] = []
  let total = 0
  while (items.length < STATEMENTS_CAP) {
    const res = await listStatements({
      ...params,
      limit: STATEMENTS_PAGE_LIMIT,
      offset: items.length,
    })
    total = res.total
    items.push(...res.items)
    if (res.items.length === 0 || items.length >= total) break
  }
  return { items, total }
}
