const WITH_THOUSANDS = /^\d{1,3}(\.\d{3})*(,\d{1,2})?$/
const PLAIN = /^\d+([.,]\d{1,2})?$/

/**
 * `"50,00"` → 5000; `"1.000,00"` → 100000; `"50.5"` → 5050. Só os dois formatos
 * acima; qualquer outra coisa (notação científica, sufixo, `1,000.50`, mais de
 * duas casas) → `null`. Trabalha em dígitos, sem float, e exige centavos > 0.
 */
export function parseBrlToCents(text: string): number | null {
  const t = text.trim()
  if (!WITH_THOUSANDS.test(t) && !PLAIN.test(t)) return null
  const [intRaw, decRaw = ''] = WITH_THOUSANDS.test(t)
    ? t.replace(/\./g, '').split(',')
    : t.split(/[.,]/)
  const cents = Number(intRaw) * 100 + Number(decRaw.padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}
