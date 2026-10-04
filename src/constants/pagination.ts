/** Tamanho de página de todo picker que busca no servidor. */
export const PICKER_PAGE_SIZE = 20

/** Teto de `limit` das listagens da API: pedido de página não passa disso. */
export const PICKER_MAX_PAGE_SIZE = 200

/**
 * Página folgada (abaixo do teto): o seletor da configuração de sync, que
 * esconde os já escolhidos, e a busca de nomes por id em lote.
 */
export const WIDE_PICKER_PAGE_SIZE = Math.min(50, PICKER_MAX_PAGE_SIZE)
