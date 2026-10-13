/**
 * A forma canônica de um id do TSE como chave de reenvio: inteiro positivo,
 * sem zeros à esquerda, de até 18 dígitos. A mesma regra da API
 * (`TSE_REPLAY_KEY_PATTERN` no voucher-api) — a tela recusa antes para o
 * operador corrigir a lista colada.
 */
export const TSE_REPLAY_KEY_PATTERN = /^[1-9]\d{0,17}$/

export interface ParsedReplayKeys {
  /** Chaves válidas, sem repetição, na ordem em que apareceram. */
  valid: string[]
  /** Pedaços que não são id do TSE, sem repetição, na ordem em que apareceram. */
  invalid: string[]
  /** Quantas ocorrências repetidas foram removidas (válidas ou não). */
  duplicates: number
  /** Quantas válidas passam do limite do servidor (a lista não é cortada). */
  overLimit: number
}

/**
 * Lê a lista que o operador colou: separa por espaço, vírgula, ponto-e-vírgula
 * ou quebra de linha, descarta vazios, deduplica preservando a ordem e
 * classifica cada pedaço. Puro — a tela mostra os contadores e só habilita o
 * envio quando `invalid` está vazio, `valid` não está e `overLimit` é zero.
 */
export function parseReplayKeys(text: string, maxKeys: number): ParsedReplayKeys {
  const seen = new Set<string>()
  const valid: string[] = []
  const invalid: string[] = []
  let duplicates = 0

  for (const token of text.split(/[\s,;]+/)) {
    if (token === '') continue
    if (seen.has(token)) {
      duplicates += 1
      continue
    }
    seen.add(token)
    if (TSE_REPLAY_KEY_PATTERN.test(token)) valid.push(token)
    else invalid.push(token)
  }

  return { valid, invalid, duplicates, overLimit: Math.max(0, valid.length - maxKeys) }
}
