import type { User } from '../types/auth.types'

export interface ScopeCompany {
  name: string
  /** Empresa inteira, inclusive unidades futuras — `units` vem vazio e quer dizer "todas". */
  allUnits: boolean
  units: string[]
}

export interface ScopeSummary {
  /**
   * - `establishment`: conta de parceiro, presa a um estabelecimento.
   * - `memberships`: conta central com vínculo(s) — o caso normal.
   * - `unrestricted`: `pagana: true` sem vínculo, vê tudo.
   * - `none`: central sem vínculo — a API responde 403 em tudo.
   * - `unknown`: `/auth/me` ainda não respondeu (ou não traz `memberships`).
   */
  kind: 'establishment' | 'memberships' | 'unrestricted' | 'none' | 'unknown'
  /** Uma linha curta para o cabeçalho; vazia quando `unknown`. */
  label: string
  /** Empresa → salas, para o popover. */
  companies: ScopeCompany[]
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

/**
 * Resume o alcance da sessão a partir do que `/auth/me` devolve. Puro, para
 * que o cabeçalho e os testes falem a mesma língua sem montar componente.
 */
export function describeScope(user: User): ScopeSummary {
  if (user.establishment) {
    return {
      kind: 'establishment',
      label: user.establishment.name,
      companies: [],
    }
  }

  const memberships = user.memberships
  if (memberships === undefined) {
    return { kind: 'unknown', label: '', companies: [] }
  }

  const companies: ScopeCompany[] = memberships.map((m) => ({
    name: m.company.name,
    allUnits: m.allUnits,
    units: m.units.map((u) => u.name),
  }))

  if (companies.length === 0) {
    return user.pagana
      ? { kind: 'unrestricted', label: 'Acesso irrestrito', companies }
      : { kind: 'none', label: 'Sem vínculo', companies }
  }

  if (companies.length === 1) {
    const [only] = companies
    const detail = only.allUnits
      ? 'todas as salas'
      : only.units.length === 1
        ? only.units[0]
        : plural(only.units.length, 'sala', 'salas')
    return { kind: 'memberships', label: `${only.name} · ${detail}`, companies }
  }

  const head = plural(companies.length, 'empresa', 'empresas')
  const everyWhole = companies.every((c) => c.allUnits)
  const noneWhole = companies.every((c) => !c.allUnits)
  const detail = everyWhole
    ? 'todas as salas'
    : noneWhole
      ? plural(
          companies.reduce((sum, c) => sum + c.units.length, 0),
          'sala',
          'salas',
        )
      : null

  return {
    kind: 'memberships',
    label: detail ? `${head} · ${detail}` : head,
    companies,
  }
}
