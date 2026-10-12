/** Política de sincronização efetiva de uma empresa ou unidade — sempre presente na resposta. */
export interface EffectiveSyncPolicy {
  status: 'ACTIVE' | 'PAUSED' | 'INACTIVE' | string
  syncVouchers: boolean
  sendIssuedEmail: boolean
  syncFrom: string | null
}

/**
 * A LINHA de política gravada para o alvo, crua — sem herança nem o portão da
 * empresa (PP-345). `null` na resposta quando ninguém configurou o alvo.
 */
export interface SyncPolicyRow {
  status: 'ACTIVE' | 'PAUSED' | 'INACTIVE' | string
  syncVouchers: boolean
  sendIssuedEmail: boolean
  /** `null` numa unidade = herda a data da empresa. */
  syncFrom: string | null
  updatedAt: string
}

/**
 * Se a empresa entra no documento de escopo do gav-tse (PP-345) — o portão
 * da POLÍTICA. O filtro global é o outro portão, avaliado pela tela com `tseId`.
 */
export interface CompanyScopeEntry {
  included: boolean
  /** `true` = entra INTEIRA (`units: []`); `false` = lista unidades (ou não entra). */
  wholeCompany: boolean
  syncFrom: string | null
}

/**
 * Se a unidade entra no documento de escopo (PP-345). Não é o mesmo que
 * `policy.status === 'ACTIVE'`: uma unidade sem linha própria herda `ACTIVE`
 * da empresa e mesmo assim fica FORA quando a empresa lista outras unidades.
 */
export interface UnitScopeEntry {
  included: boolean
  syncFrom: string | null
  /** O `syncFrom` acima é o da empresa. */
  syncFromInherited: boolean
}

/** `GET /companies` — a SPE/CNPJ espelhada do TSE. */
export interface Company {
  id: string
  name: string
  acronym: string | null
  document: string | null
  /**
   * O id da empresa no TSE (`empresa`) — a chave do filtro global. `null`
   * sem proveniência do TSE.
   */
  tseId: string | null
  policy: EffectiveSyncPolicy
  policyRow: SyncPolicyRow | null
  scopeEntry: CompanyScopeEntry
  createdAt: string
  updatedAt: string
}

/** `GET /companies/{id}/units` — a "sala de vendas". */
export interface BusinessUnit {
  id: string
  name: string
  companyId: string
  address: string | null
  cityText: string | null
  cityId: string | null
  city: { id: string; name: string; uf: string } | null
  /**
   * TRI-ESTADO: `true` ativa, `false` desativada, `null` ninguém decidiu.
   * Só `true` pode entrar num vínculo — ver `activatable`.
   */
  active: boolean | null
  activatable: boolean
  /** O id da unidade no TSE (`unidadenegocio`). `null` sem proveniência do TSE. */
  tseId: string | null
  policy: EffectiveSyncPolicy
  policyRow: SyncPolicyRow | null
  scopeEntry: UnitScopeEntry
  createdAt: string
  updatedAt: string
}
