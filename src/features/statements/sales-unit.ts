import type { ComboboxOption } from '../../components/common/Combobox'
import { formatCnpj } from './monthly-closing'
import type { StatementListItem } from './types/statement.types'

/**
 * O extrato é por sala (PP-197, decisão do dono de 08/10): um por (parceiro,
 * período, sala). Duas salas da mesma empresa são dois extratos e duas notas
 * com o mesmo CNPJ, e a soma dos extratos do mês é o fechamento do parceiro.
 * Este módulo é o que as telas precisam saber sobre isso — rótulo, ordem,
 * contagem e as opções dos filtros.
 */

export const NO_SALES_UNIT_LABEL = 'Sem sala'

type WithSalesUnit = Pick<StatementListItem, 'salesUnit'>
type WithBilling = Pick<StatementListItem, 'billedTo' | 'company'>

export function salesUnitLabel(item: WithSalesUnit): string {
  return item.salesUnit?.name ?? NO_SALES_UNIT_LABEL
}

/**
 * Contra quem o extrato é faturado, numa linha: "GAV · CNPJ 11.222.333/0001-81".
 *
 * `billedTo` manda quando existe — num extrato fechado é o valor congelado,
 * e é contra ele que a nota sai. A sigla vem de `company` só quando as duas
 * são a mesma empresa; senão o nome de `billedTo`, para nunca juntar a sigla
 * de uma empresa ao CNPJ de outra. Sem `billedTo`, a empresa de hoje, e
 * "sem CNPJ" quando ela não tem — o mesmo vazio que bloqueia a aprovação.
 * `null` só numa API anterior ao PP-197, que não manda nenhum dos dois.
 */
export function billingLabel(item: WithBilling): string | null {
  const { billedTo, company } = item
  if (billedTo) {
    const name =
      company && company.id === billedTo.companyId
        ? (company.acronym ?? company.name)
        : billedTo.name
    return `${name} · CNPJ ${formatCnpj(billedTo.cnpj)}`
  }
  if (company) {
    const name = company.acronym ?? company.name
    return company.document
      ? `${name} · CNPJ ${formatCnpj(company.document)}`
      : `${name} · sem CNPJ`
  }
  return null
}

/** Os extratos de um mês na ordem das salas, o extrato sem sala por último. */
export function sortBySalesUnit<T extends WithSalesUnit>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (!a.salesUnit || !b.salesUnit) return Number(!a.salesUnit) - Number(!b.salesUnit)
    return a.salesUnit.name.localeCompare(b.salesUnit.name, 'pt-BR')
  })
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

/**
 * "3 extratos · 1 parceiro · 3 salas" — o resumo de um lote.
 *
 * O extrato sem sala (`null`) não conta como sala: entra à parte ("· 1 sem
 * sala") para o resumo não afirmar uma sala que não existe. A sala
 * desconhecida (`undefined`: quem chama não a tem) não entra em conta
 * nenhuma, e sem nenhuma sala conhecida o resumo não fala de salas — em vez
 * de afirmar "0 salas · 1 sem sala" sobre um extrato que pode ter sala.
 */
export function batchSummary(
  items: readonly { establishmentId?: string; salesUnitId?: string | null }[],
): string {
  const partners = new Set(items.map((i, index) => i.establishmentId ?? `#${index}`))
  const units = new Set(items.flatMap((i) => (i.salesUnitId ? [i.salesUnitId] : [])))
  const withoutUnit = items.filter((i) => i.salesUnitId === null).length
  const parts = [
    plural(items.length, 'extrato', 'extratos'),
    plural(partners.size, 'parceiro', 'parceiros'),
  ]
  if (units.size > 0 || withoutUnit > 0) parts.push(plural(units.size, 'sala', 'salas'))
  if (withoutUnit > 0) parts.push(`${withoutUnit} sem sala`)
  return parts.join(' · ')
}

/**
 * As empresas que aparecem nos extratos do mês, para o filtro Empresa.
 *
 * Tiradas dos próprios extratos e não de `GET /companies`: aquela rota exige
 * `canViewCompanyStructure`, que o Financeiro não tem por padrão, e a lista
 * do mês já traz a empresa de cada linha — uma empresa sem extrato no mês só
 * daria um recorte vazio.
 */
export function companyOptions(items: readonly StatementListItem[]): ComboboxOption[] {
  const byId = new Map<string, ComboboxOption>()
  for (const { company } of items) {
    if (!company || byId.has(company.id)) continue
    byId.set(company.id, {
      value: company.id,
      label: company.acronym ? `${company.acronym} — ${company.name}` : company.name,
      hint: company.document ? formatCnpj(company.document) : 'sem CNPJ',
    })
  }
  return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
}

/** As salas dos extratos do mês (só as da empresa escolhida, quando há uma). */
export function salesUnitOptions(
  items: readonly StatementListItem[],
  companyId: string | null,
): ComboboxOption[] {
  const byId = new Map<string, ComboboxOption>()
  for (const item of items) {
    if (!item.salesUnit || byId.has(item.salesUnit.id)) continue
    if (companyId && item.company?.id !== companyId) continue
    byId.set(item.salesUnit.id, { value: item.salesUnit.id, label: item.salesUnit.name })
  }
  return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
}
