/**
 * O mês corrente em `YYYY-MM`, o mesmo formato de `?periodo=` (PP-98).
 * Compartilhado entre o Dashboard (padrão do resumo sem `?periodo=`) e o
 * `ContextBar` (mostra esse mesmo padrão no campo, sem escrevê-lo na URL).
 */
export function currentPeriod(): string {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}`
}
