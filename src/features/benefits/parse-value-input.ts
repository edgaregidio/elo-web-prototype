/** `"50,00"` → 5000; `"50"` → 5000; zero, negativo e lixo → `null`. */
export function parseBrlToCents(text: string): number | null {
  const n = parseFloat(text.trim().replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n * 100)
}
