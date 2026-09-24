import type { EstablishmentDashboardSummary } from './types/dashboard-summary.types'

/** Uma linha do bloco "Faturamentos recentes". */
export interface RecentBilling {
  id: string
  name: string
  /** `false` para um parceiro inativo listado por ter extrato no período. */
  active: boolean
  /** ISO 8601 — nunca nulo aqui: parceiro sem faturamento não vira linha. */
  lastConsumptionAt: string
  totalDueCents: number
}

/** Quantos parceiros o bloco mostra. */
export const RECENT_BILLINGS_LIMIT = 5

/**
 * Os últimos parceiros a faturar, do mais recente para o mais antigo.
 *
 * O bloco que isto alimenta substituiu uma tabela que listava TODO parceiro
 * credenciado do escopo — inclusive os de movimento zero, que `GET
 * /dashboard/summary` devolve com contadores zerados justamente porque a rota
 * responde por estabelecimento, não por atividade. Em GAV isso era uma lista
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
      // `!== false`, não `=== true`: contra uma API anterior ao PP-39 o campo
      // não vem, e ausência não é motivo para marcar alguém como inativo.
      active: entry.active !== false,
      lastConsumptionAt: entry.lastConsumptionAt as string,
      totalDueCents: entry.statements.reduce(
        (sum, statement) => sum + (statement.totalDueCents ?? 0),
        0,
      ),
    }))
    .sort(
      (a, b) =>
        b.lastConsumptionAt.localeCompare(a.lastConsumptionAt) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
    .slice(0, limit)
}
