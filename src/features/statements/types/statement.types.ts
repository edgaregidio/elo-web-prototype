export type StatementStatus =
  | 'OPEN'
  | 'CLOSED'
  | 'PENDING_ATTACHMENT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'PAID'

/** A união completa de `StatementStatus`, na ordem do fluxo de um extrato. */
export const STATEMENT_STATUSES: StatementStatus[] = [
  'OPEN',
  'CLOSED',
  'PENDING_ATTACHMENT',
  'SUBMITTED',
  'IN_REVIEW',
  'APPROVED',
  'REJECTED',
  'PAID',
]

/** Rótulo pt-BR de cada status — fonte única (Início/Financeiro, PP-98). */
export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  OPEN: 'Aberto',
  CLOSED: 'Fechado',
  PENDING_ATTACHMENT: 'Pendente de anexo',
  SUBMITTED: 'Enviado',
  IN_REVIEW: 'Em análise',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  PAID: 'Pago',
}

export type StatementTransitionAction =
  'SUBMIT' | 'START_REVIEW' | 'APPROVE' | 'REJECT' | 'MARK_PAID'

export interface StatementListItem {
  id: string
  /**
   * O parceiro, como a lista o devolve — id, nome e cidade.
   *
   * Opcional porque `PartnerDetails` já lia esta lista antes de o resumo
   * existir no contrato; quem depende do nome trata a ausência.
   *
   * É a ÚNICA fonte do id do parceiro: a API não devolve um `establishmentId`
   * solto. O tipo já declarou um, e o link montado sobre ele saiu como
   * `establishment=undefined` (PP-323).
   */
  establishment?: { id: string; name: string; city: string }
  /** Se a nota fiscal já está registrada. Booleano: a lista não resolve o anexo. */
  hasAttachment?: boolean
  period: string
  status: StatementStatus
  consumedCount: number
  /**
   * Consumos de referência quantitativa (PP-94) no período: contados à parte,
   * fora de `consumedCount` e de `totalDueCents`. Ausente numa API anterior ao
   * PP-94; a ausência vale zero.
   */
  quantitativeCount?: number
  exceptionsApprovedCount: number
  totalDueCents: number
  attachment?: StatementAttachment | null
  /**
   * O motivo da rejeição mais recente — só num extrato `REJECTED` (PP-339).
   *
   * Opcional porque a lista só passou a devolvê-lo depois do detalhe: contra
   * uma API anterior ele não vem, e a lista se comporta como antes.
   */
  reason?: string | null
  rejectionReason?: string | null
  closedAt?: string | null
  statusChangedAt: string
  /** A empresa faturada (PP-66). `null` quando não há como resolvê-la. */
  billedTo?: BilledTo | null
  billedToSource?: BilledToSource | null
  /**
   * A sala do extrato (PP-197): um extrato por (parceiro, período, sala).
   * `null` no extrato sem sala; ausente numa API anterior ao PP-197.
   */
  salesUnit?: StatementSalesUnit | null
  /** A empresa da sala — contra quem o extrato é faturado enquanto não fecha (PP-197). */
  company?: StatementCompany
}

/** A sala de um extrato (PP-197). */
export interface StatementSalesUnit {
  id: string
  name: string
}

/**
 * A empresa de um extrato (PP-197). Num extrato FECHADO quem manda é
 * `billedTo`, o valor congelado no fechamento; esta é a de hoje.
 */
export interface StatementCompany {
  id: string
  name: string
  acronym: string | null
  /** CNPJ sem formatação, como no cadastro. `null` quando a empresa não tem. */
  document: string | null
}

/** Quem anexou a NF (PP-64/PP-67) — a central da GAV ou o próprio parceiro. */
export interface StatementAttachedBy {
  id: string
  name?: string | null
  origin: 'PARTNER' | 'CENTRAL'
}

/**
 * Disponibilidade do arquivo da NF no storage (PP-62). `UNAVAILABLE` quer dizer
 * que a API não conseguiu consultar o bucket agora — não que o arquivo sumiu.
 */
export type StatementAttachmentStatus = 'PRESENT' | 'ABSENT' | 'UNAVAILABLE'

export interface StatementAttachment {
  key: string
  /**
   * O campo autoritativo (PP-62). Opcional só porque uma API anterior à
   * release não o manda — leia sempre por `attachmentAvailability`.
   */
  status?: StatementAttachmentStatus
  /** Deprecado pela API (PP-62) e AUSENTE em `UNAVAILABLE`. */
  present?: boolean
  /** `STORAGE_UNAVAILABLE` quando `status` é `UNAVAILABLE`. */
  error?: string
  url?: string
  /**
   * Quando a `url` pré-assinada expira, se a API a informar (PP-574). Opcional:
   * o contrato do detalhe ainda não o promete — ver `AttachmentLink`.
   */
  expiresAt?: string
  /** Ausente numa NF anexada antes deste campo existir. */
  attachedBy?: StatementAttachedBy | null
  attachedAt?: string
}

export interface StatementDetail {
  id: string
  period: string
  status: StatementStatus
  consumedCount: number
  /**
   * Cortesias do mês: contadas, nunca somadas em dinheiro. Opcional porque uma
   * API anterior não o manda — a tela mostra "—", nunca 0 (PP-573).
   */
  quantitativeCount?: number
  /** Exceções ainda abertas (PP-573). Opcional pelo mesmo motivo. */
  exceptionsOpenedCount?: number
  consumedTotalCents: number
  exceptionsApprovedCount: number
  exceptionsTotalCents: number
  totalDueCents: number
  attachment: StatementAttachment | null
  reason?: string | null
  rejectionReason?: string | null
  closedAt?: string | null
  statusChangedAt: string
  /** A empresa faturada (PP-66). `null` quando não há como resolvê-la. */
  billedTo?: BilledTo | null
  billedToSource?: BilledToSource | null
  /** Ver `StatementListItem.salesUnit`. */
  salesUnit?: StatementSalesUnit | null
  company?: StatementCompany
}

export interface ListStatementsParams {
  establishment?: string
  /** Os extratos faturados contra esta empresa — os de todas as salas dela (PP-197). */
  company?: string
  /** Uma ou várias salas; array vira `salesUnit=A&salesUnit=B`. O extrato sem sala nunca casa. */
  salesUnit?: string | string[]
  period?: string
  /** Intervalo de competência (YYYY-MM): `periodFrom` inclusivo, `periodTo` EXCLUSIVO. */
  periodFrom?: string
  periodTo?: string
  /** Um ou vários status; array vira `status=A&status=B`. */
  status?: StatementStatus | StatementStatus[]
  /** `period`, `statusChangedAt` ou `consumedTotalCents`; prefixo `-` inverte. */
  sort?: string
  limit?: number
  offset?: number
  /**
   * Pede o bloco `totals` — contagem e somas do recorte FILTRADO INTEIRO, não
   * da página (PP-58/PP-428). Omitido, a resposta é idêntica à de sempre e
   * nenhuma agregação roda no servidor; ver `StatementTotals`.
   */
  withTotals?: boolean
}

/**
 * O bloco `totals` de `GET /statements?withTotals=true` (PP-428). Os campos de
 * dinheiro (`sumCents`/`consumedTotalCents`/`exceptionsTotalCents`) ficam
 * AUSENTES — nunca zerados — para quem não detém permissão de agregado
 * monetário; os de contagem sempre vêm.
 */
export interface StatementTotals {
  count: number
  consumedCount: number
  issuedCount: number
  expiredCount: number
  sumCents?: number
  consumedTotalCents?: number
  exceptionsTotalCents?: number
}

export interface TransitionStatementInput {
  action: StatementTransitionAction
  reason?: string
  /** Obrigatória em `APPROVE` (PP-70). Nunca devolvida, nunca guardada. */
  password?: string
}

export interface AttachStatementInput {
  key: string
}

export interface RemoveStatementAttachmentInput {
  reason?: string
}

/**
 * De onde o CNPJ faturado foi resolvido (PP-66). `SALES_UNIT_COMPANY` é a
 * empresa da sala; `ESTABLISHMENT_COMPANY`, a primeira empresa vinculada ao
 * parceiro, no extrato sem sala e sem configuração (PP-197).
 */
export type BilledToSource =
  'ESTABLISHMENT' | 'ISSUER_COMPANY' | 'SALES_UNIT_COMPANY' | 'ESTABLISHMENT_COMPANY'

/**
 * A empresa faturada de um extrato (PP-66).
 *
 * `cnpj` vem **sem formatação**, exatamente como cadastrado: a API não formata
 * de propósito, para que nenhum consumidor precise desformatar para comparar.
 * Formatar é trabalho desta borda.
 */
export interface BilledTo {
  companyId: string
  name: string
  cnpj: string
}

/**
 * As ações que a rota de lote aceita — as de revisão de GAV.
 *
 * `SUBMIT` fica de fora porque é do parceiro e está atrelada a anexar um
 * documento por vez. O servidor deriva este mesmo conjunto da tabela de
 * transições e recusa qualquer outro como corpo malformado.
 */
export type BatchStatementAction = 'START_REVIEW' | 'APPROVE' | 'REJECT' | 'MARK_PAID'

export interface BatchTransitionInput {
  statementIds: string[]
  action: BatchStatementAction
  reason?: string
  /** Só na aprovação. Nunca guardada além do instante da confirmação. */
  password?: string
}

export interface BatchTransitionItem {
  statementId: string
  outcome: 'APPLIED' | 'REFUSED'
  code?: string
  status?: number
  message?: string
}

/**
 * O lote **não** é uma transação: a resposta é 200 mesmo quando todos os itens
 * falharam, e `items` vem na ordem em que os extratos foram pedidos.
 */
export interface BatchTransitionResult {
  items: BatchTransitionItem[]
  applied: number
  refused: number
}
