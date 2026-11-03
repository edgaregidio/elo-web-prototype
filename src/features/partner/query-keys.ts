import { queryKeys } from '../../lib/query/query-keys'

/**
 * Chave da família de vouchers: a baixa (unitária ou em lote) a invalida, e é
 * dela que a lista "Hoje" (`/parceiro/hoje`) e o resumo do dia dependem.
 */
export const PARTNER_TODAY_QUERY_KEY = queryKeys.vouchers.all
