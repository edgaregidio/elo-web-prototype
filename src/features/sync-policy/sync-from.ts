/**
 * A data de início da sincronização (`syncFrom`) no seletor da política
 * (PP-345, R3.10).
 *
 * **Só DATA, nunca hora.** O que o operador escolhe é um dia; o que vai para a
 * API é a meia-noite desse dia em America/Sao_Paulo. Dois motivos:
 *
 * - "agora" não é um corte seguro: tudo que o TSE gravou entre a meia-noite e
 *   o clique ficaria de fora sem ninguém perceber;
 * - o corte do gav-tse compara com `datacadastro`, que o TSE grava no horário
 *   de Brasília.
 *
 * Datas futuras também não são oferecidas: a empresa ficaria sincronizando
 * nada até lá, o que ninguém pediu.
 *
 * Só `Intl.DateTimeFormat` com `timeZone` (o padrão de `DetailedStatement`),
 * sem biblioteca de datas. O fuso é calculado, não fixado em -03:00.
 */

const ZONE = 'America/Sao_Paulo'

const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

interface WallClock {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function wallClockInSaoPaulo(instant: Date): WallClock {
  const parts: Record<string, number> = {}
  for (const part of PARTS.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  }
}

const pad = (value: number) => String(value).padStart(2, '0')

function dateOf(wall: WallClock): string {
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`
}

/** O dia de hoje em São Paulo (`AAAA-MM-DD`). `now` injetado: nada de relógio escondido. */
export function todayInSaoPaulo(now: Date): string {
  return dateOf(wallClockInSaoPaulo(now))
}

/**
 * A meia-noite de `AAAA-MM-DD` em São Paulo, como instante ISO (UTC). Lança
 * para uma data mal formada — quem chama já validou o campo.
 */
export function toSyncFromInstant(date: string): string {
  const match = DATE_ONLY.exec(date)
  if (!match) throw new Error(`data inválida: ${date}`)
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const guess = Date.UTC(year, month - 1, day)
  const wall = wallClockInSaoPaulo(new Date(guess))
  const wallAsUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  )
  // `wallAsUtc - guess` é o deslocamento do fuso naquele instante (-3 h hoje).
  return new Date(guess - (wallAsUtc - guess)).toISOString()
}

/**
 * Um `syncFrom` vindo da API, como o seletor o mostra: o dia em São Paulo e se
 * o instante NÃO é a meia-noite de lá — um valor gravado antes desta tela
 * (`2026-05-29T15:42:00Z`), que é preservado byte a byte até alguém mexer.
 */
export function fromSyncFromInstant(iso: string): { date: string; nonMidnight: boolean } {
  const wall = wallClockInSaoPaulo(new Date(iso))
  return {
    date: dateOf(wall),
    nonMidnight: wall.hour !== 0 || wall.minute !== 0 || wall.second !== 0,
  }
}

/** Uma data que o seletor oferece: bem formada e não depois de hoje (SP). */
export function isOfferableSyncFrom(date: string, now: Date): boolean {
  if (!DATE_ONLY.test(date)) return false
  if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return false
  return date <= todayInSaoPaulo(now)
}

const DISPLAY = new Intl.DateTimeFormat('pt-BR', {
  timeZone: ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

/** `dd/mm/aaaa` em São Paulo. */
export function formatSyncFrom(iso: string): string {
  return DISPLAY.format(new Date(iso))
}
