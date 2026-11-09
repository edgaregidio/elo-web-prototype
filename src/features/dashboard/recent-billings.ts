import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** Uma linha do bloco "Faturamentos recentes". */
export interface RecentBilling {
  id: string
  name: string
  /** `false` para um parceiro inativo listado por ter extrato no período. */
  active: boolean
  /** ISO 8601 — nunca nulo aqui: parceiro sem faturamento não vira linha. */
  lastConsumptionAt: string
  /**
   * A soma do repasse dos extratos do parceiro no período, ou `null` quando
   * não há valor a mostrar: algum extrato sem `totalDueCents` (ausente para
   * quem não tem acesso ao extrato detalhado, PP-773; `null` na leitura ao
   * vivo) ou nenhum extrato. Nunca um "R$ 0,00" no lugar do ausente (PP-829).
   */
  totalDueCents: number | null
}

/** Quantos parceiros o bloco mostra. */
export const RECENT_BILLINGS_LIMIT = 5

/**
 * Os últimos parceiros a faturar, do mais recente para o mais antigo.
 *
 * O bloco que isto alimenta substituiu uma tabela que listava TODO parceiro
 * da resposta — inclusive os de movimento zero, que `GET /dashboard/summary`
 * devolve com contadores zerados justamente porque a rota responde por
 * estabelecimento, não por atividade. (Desde o PP-39 a resposta traz todo
 * parceiro ATIVO do escopo e, além deles, os inativos com extrato no período,
 * marcados com `active: false`.) Em GAV isso era uma lista
 * de rolagem infinita onde nada se achava.
 *
 * O corte mora aqui e não na API de propósito: o card de Repasse Acumulado
 * soma TODOS os estabelecimentos da mesma resposta, então a lista inteira
 * continua sendo necessária — cortar no servidor quebraria o card ao lado.
 *
 * `lastConsumptionAt` nulo é descarte, não ordenação no fim: um statement sem
 * consumo (aberto só por exceção, por exemplo) não é um faturamento, e uma
 * linha de faturamento sem data não diz nada.
 *
 * Empate de data desempata por nome para a ordem ser determinística — sem
 * isso, dois consumos no mesmo instante trocariam de lugar entre renders
 * conforme a ordem que a API devolvesse.
 */
export function recentBillings(
  establishments: EstablishmentDashboardSummary[],
  limit: number = RECENT_BILLINGS_LIMIT,
): RecentBilling[] {
  return establishments
    .filter((entry) => entry.lastConsumptionAt !== null)
    .map((entry) => ({
      id: entry.establishment.id,
      name: entry.establishment.name,
      active: entry.active,
      lastConsumptionAt: entry.lastConsumptionAt as string,
      totalDueCents: sumKnownCents(entry.statements.map((statement) => statement.totalDueCents)),
    }))
    .sort(
      (a, b) =>
        b.lastConsumptionAt.localeCompare(a.lastConsumptionAt) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
    .slice(0, limit)
}

/**
 * A soma, ou `null` se a lista é vazia ou algum valor não é número. Vazia é
 * `null` aqui (e 0 em `summarizeDashboard`) de propósito: uma linha deste
 * bloco é um faturamento, e sem extrato não há repasse a anotar ao lado da
 * data; o cartão do mês, ao contrário, soma o período inteiro, e período sem
 * extrato é repasse zero de verdade (para quem tem acesso).
 */
function sumKnownCents(values: Array<number | null | undefined>): number | null {
  if (values.length === 0) return null
  let sum = 0
  for (const value of values) {
    if (typeof value !== 'number') return null
    sum += value
  }
  return sum
}
