import type { BusinessUnit, Company, SyncPolicyRow } from '../companies/types/company.types'
import type { SyncFilterDocument } from '../sync-config/types/sync-config.types'

/**
 * O EFEITO COMBINADO de dois portões independentes (PP-345, R3.7):
 *
 * 1. **O filtro global** (`/sync-config`, super-admin): quais empresas e
 *    unidades do TSE entram no Elo. Lista vazia = sem estreitamento.
 * 2. **A política** (por empresa/unidade, `canConfigureCompanySync`): se o
 *    alvo entra no documento de escopo do gav-tse, e desde quando
 *    (`scopeEntry`, calculado pelo servidor pela mesma regra do documento).
 *
 * Um alvo só sincroniza com os DOIS abertos. Puro: a tela só formata.
 */

/** O portão do filtro global para um alvo. */
export type GlobalGate =
  /** O filtro alcança o alvo inteiro. */
  | 'in'
  /**
   * Empresa com `units` preenchido: só o B2C das unidades listadas entra; o
   * PJ não é alcançado por `units`.
   */
  | 'partial'
  | 'out'
  /**
   * Filtro desconhecido (sem permissão para lê-lo, gav-tse fora, ilegível)
   * ou alvo sem id do TSE.
   */
  | 'unknown'

/** O portão da política para um alvo. */
export type PolicyGate =
  | 'in'
  /** Nenhuma política configurada (para a unidade: na empresa dela). */
  | 'missing'
  /** Há política, mas pausada, inativa, sem vouchers ou sem data. */
  | 'off'
  /** A empresa sincroniza listando unidades, e esta não está na lista. */
  | 'notListed'

export type BlockedBy =
  'policy-missing' | 'policy-off' | 'policy-not-listed' | 'global-filter' | 'both'

export type CombinedEffect =
  | { kind: 'syncs'; since: string | null; partial: boolean }
  | { kind: 'blocked'; by: BlockedBy; policy: PolicyGate; global: GlobalGate }
  | { kind: 'unknown'; since: string | null }

const narrows = (ids: readonly string[]) => ids.length > 0

export function globalGateForCompany(
  company: Pick<Company, 'tseId'>,
  filter: SyncFilterDocument | null,
): GlobalGate {
  if (!filter) return 'unknown'
  if (narrows(filter.tenants)) {
    if (company.tseId === null) return 'unknown'
    if (!filter.tenants.includes(company.tseId)) return 'out'
  }
  return narrows(filter.units) ? 'partial' : 'in'
}

export function globalGateForUnit(
  unit: Pick<BusinessUnit, 'tseId'>,
  company: Pick<Company, 'tseId'>,
  filter: SyncFilterDocument | null,
): GlobalGate {
  if (!filter) return 'unknown'
  if (narrows(filter.tenants)) {
    if (company.tseId === null) return 'unknown'
    if (!filter.tenants.includes(company.tseId)) return 'out'
  }
  if (narrows(filter.units)) {
    if (unit.tseId === null) return 'unknown'
    if (!filter.units.includes(unit.tseId)) return 'out'
  }
  return 'in'
}

const missingOrOff = (row: SyncPolicyRow | null): PolicyGate => (row ? 'off' : 'missing')

export function policyGateForCompany(
  company: Pick<Company, 'policyRow' | 'scopeEntry'>,
): PolicyGate {
  return company.scopeEntry.included ? 'in' : missingOrOff(company.policyRow)
}

export function policyGateForUnit(
  unit: Pick<BusinessUnit, 'policyRow' | 'scopeEntry'>,
  company: Pick<Company, 'policyRow' | 'scopeEntry'>,
): PolicyGate {
  if (unit.scopeEntry.included) return 'in'
  // A empresa não entra: o motivo é dela, não da unidade.
  if (!company.scopeEntry.included) return missingOrOff(company.policyRow)
  // A empresa entra listando unidades, e esta ficou de fora: com linha
  // própria, ela está parada; sem linha, herda `ACTIVE` em `policy` mas não
  // está na lista (o caso que `scopeEntry` existe para mostrar).
  return unit.policyRow ? 'off' : 'notListed'
}

const POLICY_BLOCK: Record<Exclude<PolicyGate, 'in'>, BlockedBy> = {
  missing: 'policy-missing',
  off: 'policy-off',
  notListed: 'policy-not-listed',
}

export function combinedEffect(
  policy: PolicyGate,
  global: GlobalGate,
  since: string | null,
): CombinedEffect {
  if (policy !== 'in') {
    return {
      kind: 'blocked',
      by: global === 'out' ? 'both' : POLICY_BLOCK[policy],
      policy,
      global,
    }
  }
  if (global === 'out') return { kind: 'blocked', by: 'global-filter', policy, global }
  if (global === 'unknown') return { kind: 'unknown', since }
  return { kind: 'syncs', since, partial: global === 'partial' }
}

export function companyEffect(
  company: Pick<Company, 'tseId' | 'policyRow' | 'scopeEntry'>,
  filter: SyncFilterDocument | null,
): CombinedEffect {
  return combinedEffect(
    policyGateForCompany(company),
    globalGateForCompany(company, filter),
    company.scopeEntry.syncFrom,
  )
}

export function unitEffect(
  unit: Pick<BusinessUnit, 'tseId' | 'policyRow' | 'scopeEntry'>,
  company: Pick<Company, 'tseId' | 'policyRow' | 'scopeEntry'>,
  filter: SyncFilterDocument | null,
): CombinedEffect {
  return combinedEffect(
    policyGateForUnit(unit, company),
    globalGateForUnit(unit, company, filter),
    unit.scopeEntry.syncFrom,
  )
}
