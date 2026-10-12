/**
 * Carimbo ISO 8601 com data, hora e fuso (`2026-10-04T09:00:00Z`, com ou sem
 * segundos/frações, `Z` ou `±hh:mm`) e uma data que existe. Não basta o
 * `Date.parse` entender: ele aceita `"1"` ou `"2024"`, e um carimbo assim
 * faria um push recém-publicado parecer travado há anos. O fuso SEM os
 * dois-pontos (`+0300`) fica de fora: nem todo navegador o lê.
 */
const ISO_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/
export const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string') return false
  const match = ISO_TIMESTAMP.exec(value)
  if (!match || Number.isNaN(Date.parse(value))) return false
  // O `Date.parse` rola datas que não existem (30/02 vira 02/03): conferir
  // o calendário e o relógio pelos próprios números.
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth && hour <= 23 && minute <= 59
}
