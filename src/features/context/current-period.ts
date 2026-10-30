/**
 * O mês corrente em `YYYY-MM`, o mesmo formato de `?periodo=` (PP-98).
 * Compartilhado entre o Início (padrão do resumo sem `?periodo=`), Relatórios e o
 * `ContextBar` (mostra esse mesmo padrão no campo, sem escrevê-lo na URL).
 */
export function currentPeriod(): string {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}`
}

const PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/
const MIN_PERIOD_YEAR = 1970
const MAX_PERIOD_YEAR = 2100

/**
 * `YYYY-MM` com um ano plausível (1970–2100). O `<input type="month">`
 * passa por anos como `0002`, `0020` e `0202` enquanto o usuário digita
 * `2026`: todos casam com `\d{4}`, e nenhum deve virar um filtro.
 */
export function isValidPeriod(value: string | null | undefined): value is string {
  if (!value) return false
  const match = PERIOD_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  return year >= MIN_PERIOD_YEAR && year <= MAX_PERIOD_YEAR
}
