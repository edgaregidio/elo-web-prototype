/**
 * O beneficiário canônico TIPADO, espelhando o contrato do elo-api.
 *
 * O núcleo carrega só o discriminador (`kind`); o que é específico de cada
 * tipo vive num perfil próprio. É por isso que um terceiro tipo, no futuro,
 * acrescenta um perfil e não uma coluna a mais em todo mundo.
 */
export const BENEFICIARY_KINDS = ['COUPLE', 'COMPANY'] as const
export type BeneficiaryKind = (typeof BENEFICIARY_KINDS)[number]

/** Rótulos de tela. O contrato viaja em inglês; o usuário lê português. */
export const BENEFICIARY_KIND_LABELS: Record<BeneficiaryKind, string> = {
  COUPLE: 'Casal',
  COMPANY: 'PJ',
}

/**
 * Como a plataforma classifica um beneficiário PJ. É atributo GERIDO AQUI,
 * não um fato importado do TSE — o sinal de lá é sujo demais para ser fonte.
 * Por isso o padrão é `UNKNOWN`: quem ingere não sabe, e um operador corrige.
 */
export const COMPANY_CLASSIFICATIONS = ['EMPLOYEE', 'PARTNER', 'UNKNOWN'] as const
export type CompanyClassification = (typeof COMPANY_CLASSIFICATIONS)[number]

export const COMPANY_CLASSIFICATION_LABELS: Record<CompanyClassification, string> = {
  EMPLOYEE: 'Funcionário',
  PARTNER: 'Parceiro',
  UNKNOWN: 'A classificar',
}

export interface CoupleProfile {
  partnerOneName?: string | null
  partnerTwoName?: string | null
}

export interface CompanyProfile {
  /** CNPJ (MEI, no caso típico) ou CPF. Opcional: quem nasce da ingestão do
   *  TSE chega só com nome — o evento não carrega documento, por decisão de
   *  privacidade. O documento entra depois, por aqui. */
  document?: string | null
  legalName?: string | null
  classification: CompanyClassification
}

export type BeneficiaryProfile = CoupleProfile | CompanyProfile

/**
 * Vocabulário de sincronização com o TSE, espelhando `SyncStatusDto` do
 * elo-api. `PENDING` é o estado do write-through em voo; `CONFLICT` é quando
 * o gav-tse rejeitou o comando.
 */
export const SYNC_STATUSES = ['SYNCED', 'STALE', 'CONFLICT', 'ORPHANED', 'PENDING'] as const
export type SyncStatus = (typeof SYNC_STATUSES)[number]

export interface BeneficiarySync {
  /** `null` para um beneficiário INTERNAL, que nunca passou pelo ingest. */
  status: SyncStatus | null
  /** Quando o comando de edição em voo foi pedido ao gav-tse. Presente em PENDING. */
  requestedAt: string | null
  /** A última mensagem de falha que o gav-tse reportou, verbatim. Presente em CONFLICT. */
  error: string | null
}

export interface Beneficiary {
  id: string
  kind: BeneficiaryKind
  name: string
  phone: string | null
  email: string | null
  /** Ausente em linha legada que ainda não ganhou perfil; a UI degrada. */
  profile?: BeneficiaryProfile | null
  /**
   * Obrigatórios: o mapper do elo-api é único e preenche `source`/`sync` em
   * TODA resposta (list, get, create, update, delete) — nunca há uma rota
   * que devolva o beneficiário sem esse par. Afrouxar para opcional aqui
   * esconderia uma regressão real do contrato atrás de um `undefined` mudo.
   */
  source: 'TSE' | 'INTERNAL'
  sync: BeneficiarySync
  createdAt: string
  updatedAt: string
}

/** Estreita o perfil pelo discriminador do PRÓPRIO beneficiário, que é a
 *  única fonte confiável — o perfil sozinho não se distingue. */
export function companyProfileOf(b: Beneficiary): CompanyProfile | null {
  return b.kind === 'COMPANY' ? ((b.profile as CompanyProfile | null) ?? null) : null
}

export function coupleProfileOf(b: Beneficiary): CoupleProfile | null {
  return b.kind === 'COUPLE' ? ((b.profile as CoupleProfile | null) ?? null) : null
}

/**
 * Estado do formulário do editor de beneficiário (só edição — o cadastro é do
 * TSE, PP-497). Os dois perfis são campos separados (e não um `profile`
 * polimórfico) porque é assim que a API os aceita no PATCH, e porque mandar o
 * do tipo errado é 400, nunca silencioso.
 */
export interface BeneficiaryFormState {
  kind: BeneficiaryKind
  name: string
  phone?: string | null
  email?: string | null
  coupleProfile?: CoupleProfile
  companyProfile?: Partial<CompanyProfile>
}

/**
 * `kind` NÃO entra: mudar a natureza de um beneficiário que já tem vouchers
 * emitidos com o carimbo do tipo antigo é decisão que ninguém pediu, e a API
 * responde 400 se o campo vier — com qualquer valor, inclusive `null`.
 */
export interface UpdateBeneficiaryInput {
  name?: string
  phone?: string | null
  email?: string | null
  coupleProfile?: CoupleProfile
  companyProfile?: Partial<CompanyProfile>
}
