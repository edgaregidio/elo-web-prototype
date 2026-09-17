/** Política de sincronização efetiva de uma empresa ou unidade — sempre presente na resposta. */
export interface EffectiveSyncPolicy {
  status: 'ACTIVE' | 'INACTIVE' | string
  syncVouchers: boolean
  sendIssuedEmail: boolean
  syncFrom: string | null
}

/** `GET /companies` — a SPE/CNPJ espelhada do TSE. */
export interface Company {
  id: string
  name: string
  acronym: string | null
  document: string | null
  policy: EffectiveSyncPolicy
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
  policy: EffectiveSyncPolicy
  createdAt: string
  updatedAt: string
}
