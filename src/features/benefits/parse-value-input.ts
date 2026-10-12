// Milhar de verdade: o 1º grupo não começa com 0 (`0.050` não é R$ 50,00).
const WITH_THOUSANDS = /^(0|[1-9]\d{0,2}(\.\d{3})*)(,\d{1,2})?$/
const PLAIN = /^\d+([.,]\d{1,2})?$/

/** O maior valor que cabe no `int[]` do Postgres: R$ 21.474.836,47. */
export const MAX_VALUE_CENTS = 2_147_483_647

/**
 * Centavos de um texto bem formado, sem teto; `null` só para formato inválido
 * ou zero. Bem formado mas além do inteiro seguro do JS vira `Infinity`: é
 * "muito alto", não "inválido".
 */
function parseUncapped(text: string): number | null {
  const t = text.trim()
  const thousands = WITH_THOUSANDS.test(t)
  if (!thousands && !PLAIN.test(t)) return null
  const [intRaw, decRaw = ''] = thousands ? t.replace(/\./g, '').split(',') : t.split(/[.,]/)
  const cents = Number(intRaw) * 100 + Number(decRaw.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return Infinity
  return cents > 0 ? cents : null
}

/**
 * `"50,00"` → 5000; `"1.000,00"` → 100000; `"50.5"` → 5050. Só os dois formatos
 * acima; qualquer outra coisa (notação científica, sufixo, `1,000.50`, mais de
 * duas casas, zero à esquerda no milhar) → `null`. Trabalha em dígitos, sem
 * float, exige centavos > 0 e recusa acima de `MAX_VALUE_CENTS`.
 */
export function parseBrlToCents(text: string): number | null {
  const cents = parseUncapped(text)
  return cents !== null && cents <= MAX_VALUE_CENTS ? cents : null
}

/** O texto é um valor bem formado, mas passa do teto — para distinguir de "inválido". */
export function exceedsMaxValue(text: string): boolean {
  const cents = parseUncapped(text)
  return cents !== null && cents > MAX_VALUE_CENTS
}
