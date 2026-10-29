import type { PermissionRequirement } from '../../features/auth/permissions/permission-requirement'
import { isValidPeriod } from '../../features/context/current-period'

/** As seis abas de `/relatorios` (`?aba=`), na ordem do Jira. */
export const REPORT_TABS = [
  { key: 'visao-geral', label: 'Visão geral' },
  { key: 'uso', label: 'Uso' },
  { key: 'repasse', label: 'Repasse' },
  { key: 'ranking', label: 'Ranking' },
  { key: 'por-brinde', label: 'Por tipo de brinde' },
  { key: 'pendencias', label: 'Pendências financeiras' },
] as const

export type ReportTabKey = (typeof REPORT_TABS)[number]['key']

export const TAB_PARAM = 'aba'
export const FROM_PARAM = 'de'
export const TO_PARAM = 'ate'
export const PARTNER_PARAM = 'parceiro'
export const GROUP_PARAM = 'agrupar'
export const ORDER_PARAM = 'ordem'

/** Meses do intervalo padrão: os últimos 6, terminando no mês atual. */
export const DEFAULT_RANGE_MONTHS = 6

/**
 * O que cada aba sabe filtrar — a rota dela aceita, a barra habilita; o que
 * não aceita fica desabilitado com a explicação (D-T16-8): "na dúvida, não
 * mostrar um filtro que não filtra".
 */
export const TAB_SUPPORT: Record<
  ReportTabKey,
  { period: boolean; structure: boolean; partner: boolean; note?: string }
> = {
  'visao-geral': { period: true, structure: true, partner: true },
  uso: {
    period: true,
    structure: false,
    partner: false,
    note: 'A taxa de uso é o consumo do intervalo dividido pelas emissões do intervalo (sem as quantitativas), e passa de 100% quando entram consumos de vouchers emitidos antes. A taxa não se recorta por empresa, sala nem parceiro: a API calcula sobre todo o seu acesso.',
  },
  repasse: { period: true, structure: true, partner: true },
  ranking: { period: true, structure: true, partner: true },
  'por-brinde': { period: true, structure: true, partner: true },
  pendencias: {
    period: false,
    structure: false,
    partner: true,
    note: 'Posição de hoje: só extratos fechados e ainda não pagos (rejeitados ficam de fora); as faixas contam os dias desde o fechamento, sem período e sem os filtros de empresa/sala do cabeçalho.',
  },
}

function shiftMonth(period: string, delta: number): string {
  const [year, month] = period.split('-').map(Number)
  const index = year * 12 + (month - 1) + delta
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

export function monthsBack(period: string, count: number): string {
  return shiftMonth(period, -(count - 1))
}

/** `2026-07` → `jul/2026`. */
export function monthLabel(period: string): string {
  const [year, month] = period.split('-').map(Number)
  if (!year || !month) return period
  const name = new Date(Date.UTC(year, month - 1, 1))
    .toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
    .replace('.', '')
  return `${name}/${year}`
}

export interface ReportFilters {
  tab: ReportTabKey
  from: string
  to: string
  partner?: string
  group?: string
  order?: string
}

/**
 * Lê os filtros da URL. Sem `de`/`ate` (ou com um valor inválido), o padrão
 * são os últimos 6 meses até `current` — sem escrever na URL. Intervalo
 * invertido é trocado, não recusado.
 */
export function parseReportFilters(params: URLSearchParams, current: string): ReportFilters {
  const rawTab = params.get(TAB_PARAM)
  const tab = (REPORT_TABS.find((t) => t.key === rawTab)?.key ?? 'visao-geral') as ReportTabKey
  const rawTo = params.get(TO_PARAM)
  const rawFrom = params.get(FROM_PARAM)
  let to = isValidPeriod(rawTo) ? rawTo : current
  let from = isValidPeriod(rawFrom) ? rawFrom : monthsBack(to, DEFAULT_RANGE_MONTHS)
  if (from > to) [from, to] = [to, from]
  return {
    tab,
    from,
    to,
    partner: params.get(PARTNER_PARAM) || undefined,
    group: params.get(GROUP_PARAM) || undefined,
    order: params.get(ORDER_PARAM) || undefined,
  }
}

/** Todos os meses de `from` a `to`, inclusive. */
export function monthRange(from: string, to: string): string[] {
  const months: string[] = []
  for (let m = from; m <= to && months.length < 240; m = shiftMonth(m, 1)) months.push(m)
  return months
}

/** Quem pode buscar parceiros: as flags que `GET /establishments` aceita (AC5, sem 403). */
export const PARTNER_PICKER_REQUIREMENT: PermissionRequirement = {
  any: ['canManageMasterData', 'canReviewStatements'],
}

/**
 * Se o seletor de parceiro aparece — e, portanto, se `?parceiro=` vale. Uma
 * regra só para a barra e para o contexto: um filtro que a pessoa não vê nem
 * consegue tirar não pode recortar a tela (review high da release PP-26).
 */
export function canPickPartner(perm: {
  isCentral: boolean
  can: (requirement: PermissionRequirement) => boolean
}): boolean {
  return perm.isCentral && perm.can(PARTNER_PICKER_REQUIREMENT)
}
