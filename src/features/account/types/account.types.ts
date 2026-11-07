/**
 * O contrato da conta do parceiro (PP-141), como a API o devolve.
 *
 * **Todo valor agregado é OPCIONAL, e é o contrato, não descuido.** Para quem não
 * tem uma permissão que exponha totais monetários a API responde 200 com as
 * contagens e as chaves de valor AUSENTES — nunca zeradas. Um `?? 0` em qualquer
 * destes campos transforma "não sei" em "não deve nada", que é exatamente o erro
 * que o gate existe para não cometer: a tela decide o que mostrar pela AUSÊNCIA da
 * chave, nunca por um valor padrão.
 */
export type AccountDirection = 'CREDIT' | 'DEBIT'

export type AccountEntryKind =
  | 'VOUCHER_CONSUMED'
  | 'VOUCHER_CONSUMPTION_REVERSED'
  | 'EXCEPTION_SETTLED'
  | 'EXCEPTION_CORRECTION'
  | 'STATEMENT_PAID'
  | 'MANUAL_ADJUSTMENT'

export interface AccountSummary {
  establishmentId: string
  /** `YYYY-MM`. */
  period: string
  asOf: string
  /**
   * `true` para a central recortada por empresa/sala sem
   * `canViewTenantWideStatements` (PP-831): as somas e contagens são só das linhas
   * do recorte dela (consumos e pagamentos de extrato da sua estrutura — exceções e
   * ajustes manuais ficam de fora) e os TRÊS saldos (`currentBalanceCents`,
   * `openingBalanceCents`, `closingBalanceCents`) vêm ausentes, também com
   * permissão monetária: são saldos da conta inteira. Nas linhas,
   * `balanceAfterCents` também falta. Ausente ou `false` para Pagana, o parceiro e
   * a central de tenant inteiro, que leem a conta inteira.
   */
  scoped?: boolean
  /** A soma de TODOS os lançamentos: o que a GAV deve ao parceiro agora (negativo = crédito da GAV). */
  currentBalanceCents?: number
  openingBalanceCents?: number
  creditsCents?: number
  debitsCents?: number
  closingBalanceCents?: number
  creditCount: number
  debitCount: number
  quantitativeCount: number
}

export interface AccountEntryVoucher {
  id: string
  /** Ausente quando o voucher não foi encontrado: a linha sai sem detalhe, não com erro. */
  code?: string
  beneficiaryName?: string
  benefitName?: string
}

export interface AccountEntryException {
  id: string
  protocolCode?: string
}

export interface AccountEntryStatement {
  id: string
  period: string
  status: string
  /** A empresa da GAV contra a qual o extrato foi faturado, congelada no fechamento (ADR-0026). */
  billedCompanyName?: string
}

export interface AccountEntry {
  id: string
  occurredAt: string
  period: string
  direction: AccountDirection
  kind: AccountEntryKind
  /** Sempre `>= 0`: o sinal é `direction`. */
  amountCents: number
  quantity: number
  /** Linha de referência quantitativa (cortesia): contada, nunca somada. */
  quantitative: boolean
  /** O saldo DEPOIS desta linha. Ausente sem permissão monetária e na conta recortada. */
  balanceAfterCents?: number
  note: string | null
  createdByUserId: string | null
  voucher: AccountEntryVoucher | null
  exception: AccountEntryException | null
  statement: AccountEntryStatement | null
}

export interface ListAccountEntriesParams {
  period?: string
  occurredAtFrom?: string
  occurredAtTo?: string
  kind?: AccountEntryKind
  direction?: AccountDirection
  limit?: number
  offset?: number
  sort?: string
}

/** O recorte de um export: os filtros da listagem, sem a paginação. */
export type AccountExportParams = Omit<ListAccountEntriesParams, 'limit' | 'offset'>

export interface CreateAccountAdjustmentInput {
  direction: AccountDirection
  /** Centavos, estritamente positivo. */
  amountCents: number
  note: string
  /** ISO 8601. Omitido, a API assume o instante do lançamento. */
  occurredAt?: string
  period?: string
}

export type AccountExportFormat = 'pdf' | 'xlsx'
