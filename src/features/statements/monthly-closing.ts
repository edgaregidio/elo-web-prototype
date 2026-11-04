import type { PermissionFlag } from '../auth/permissions/permissions.catalog'
import { rejectionReasonOf } from '../partners/rejection-reason'
import type {
  BatchStatementAction,
  BilledTo,
  StatementListItem,
  StatementStatus,
} from './types/statement.types'

/**
 * Quantos extratos o servidor aceita num lote.
 *
 * Repetido aqui, e a repetição é consciente: o teto de verdade é o do
 * servidor (`STATEMENT_BATCH_LIMIT`, PP-70) e ele continua recusando um corpo
 * maior. Esta cópia existe só para a tela IMPEDIR antes, com uma explicação, em
 * vez de deixar o operador montar uma seleção de 150 e receber um 400 genérico
 * depois. Se os dois divergirem, quem manda é o servidor e o pior que acontece
 * é a tela ser mais restritiva ou mostrar o aviso tarde demais — nunca uma
 * escrita indevida.
 */
export const STATEMENT_BATCH_LIMIT = 100

/**
 * As etapas que o fechamento mensal resume, na ordem do fluxo.
 *
 * `OPEN` e `CLOSED` ficam de fora: são estados da PROJEÇÃO, não do fluxo de
 * revisão — o mês ainda está sendo escriturado e não há o que o Financeiro
 * faça com eles. A tela é sobre o que já chegou à mesa.
 */
export const CLOSING_STAGES = [
  { status: 'PENDING_ATTACHMENT', label: 'Aguardando NF' },
  { status: 'REJECTED', label: 'Rejeitados — aguardando nova NF' },
  { status: 'SUBMITTED', label: 'NF recebida' },
  { status: 'IN_REVIEW', label: 'Em análise' },
  { status: 'APPROVED', label: 'Aprovados' },
  { status: 'PAID', label: 'Pagos' },
] as const satisfies readonly { status: StatementStatus; label: string }[]

export type ClosingStage = (typeof CLOSING_STAGES)[number]['status']

/**
 * A tabela de transições, do lado da tela.
 *
 * **É um espelho e está declarado como tal.** A tabela de verdade vive em
 * `statement-transitions.ts` no servidor, que é quem recusa; esta cópia existe
 * para DESABILITAR um botão antes do clique, que é uma pergunta que só a tela
 * pode responder (ela conhece a seleção; o servidor conhece um pedido por vez).
 *
 * Divergir custa pouco e sempre na direção segura: um botão habilitado a mais
 * vira uma recusa item a item que a tela já sabe apresentar; um a menos vira
 * uma ação que o operador não consegue tomar pela tela. Nenhum dos dois é uma
 * escrita indevida — o servidor decide.
 */
const LEGAL_FROM: Record<BatchStatementAction, readonly StatementStatus[]> = {
  START_REVIEW: ['SUBMITTED'],
  APPROVE: ['IN_REVIEW'],
  REJECT: ['IN_REVIEW'],
  MARK_PAID: ['APPROVED'],
}

/**
 * `requires` é a flag que o servidor cobra por ação (`statement-transitions.ts`).
 * Hoje as quatro pedem a mesma, que é também a da rota desta tela — mas é por
 * AÇÃO que o servidor decide, e é por ação que o menu da linha esconde.
 */
export const BATCH_ACTIONS = [
  { action: 'START_REVIEW', label: 'Iniciar análise', requires: 'canReviewStatements' },
  { action: 'APPROVE', label: 'Aprovar', requires: 'canReviewStatements' },
  { action: 'REJECT', label: 'Rejeitar', requires: 'canReviewStatements' },
  { action: 'MARK_PAID', label: 'Marcar como paga', requires: 'canReviewStatements' },
] as const satisfies readonly {
  action: BatchStatementAction
  label: string
  requires: PermissionFlag
}[]

export type BatchActionOption = (typeof BATCH_ACTIONS)[number]

/**
 * As ações do menu de UMA linha (PP-324): as mesmas do lote, restritas ao que
 * o status daquele extrato permite e ao que o usuário pode executar.
 *
 * A legalidade sai de `LEGAL_FROM`, a mesma tabela de `availabilityFor` — o
 * menu e o lote não podem discordar sobre o que cabe num extrato. Aqui a ação
 * que não cabe SOME, em vez de aparecer desabilitada com o motivo: no lote o
 * botão é um só para a seleção inteira e precisa explicar por que não vale; no
 * menu a lista já é a daquele extrato.
 */
export function rowActionsFor(
  item: Pick<StatementListItem, 'status'>,
  hasPermission: (flag: PermissionFlag) => boolean,
): BatchActionOption[] {
  return BATCH_ACTIONS.filter(
    ({ action, requires }) => LEGAL_FROM[action].includes(item.status) && hasPermission(requires),
  )
}

/**
 * O texto do menu da linha quando `rowActionsFor` não sobrou nada (PP-324).
 *
 * São dois motivos diferentes e o texto não pode trocar um pelo outro: o status
 * não admite ação nenhuma, ou admite e o perfil é que não pode — o que inclui a
 * janela em que o catálogo de permissões ainda não carregou. Dizer "neste
 * status" no segundo caso afirma ao operador algo falso sobre o extrato.
 */
export function rowActionsEmptyMessage(item: Pick<StatementListItem, 'status'>): string {
  const legal = BATCH_ACTIONS.some(({ action }) => LEGAL_FROM[action].includes(item.status))
  return legal
    ? 'Seu perfil não pode executar as ações deste extrato.'
    : 'Nenhuma ação disponível neste status.'
}

/** `yyyy-mm` do mês ANTERIOR ao de `reference` — o padrão da tela. */
export function previousMonth(reference: Date = new Date()): string {
  const year = reference.getFullYear()
  const month = reference.getMonth() // 0-based, então este já É o mês anterior
  const target = month === 0 ? new Date(year - 1, 11, 1) : new Date(year, month - 1, 1)
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Extratos que o fechamento automático NÃO fechou — `OPEN` ou `CLOSED` de um
 * período que já devia ter virado uma das etapas de revisão. Ao contrário das
 * etapas em `CLOSING_STAGES`, isto não é um ponto do fluxo: é o sinal de que o
 * `StatementCloseService` divergiu para aquele parceiro (ver logs) e o mês
 * ficou com um extrato que ninguém vai revisar sem alguém notar primeiro.
 */
export const NOT_CLOSED_STATUSES = ['OPEN', 'CLOSED'] as const satisfies readonly StatementStatus[]

/** A chave do cartão "Não fechados" no resumo — nunca colide com um `StatementStatus` real. */
export const NOT_CLOSED_STAGE_KEY = 'NOT_CLOSED'

export interface StageSummary {
  /** `ClosingStage` para as seis etapas; `NOT_CLOSED_STAGE_KEY` para o cartão de divergência. */
  status: ClosingStage | typeof NOT_CLOSED_STAGE_KEY
  label: string
  count: number
  totalCents: number
  /** Os status reais que este cartão soma — mais de um só para "Não fechados". */
  statuses: readonly StatementStatus[]
}

/**
 * Quantos extratos e quanto dinheiro em cada etapa — e, à frente das seis, o
 * cartão de "Não fechados".
 *
 * Calculado sobre as linhas CARREGADAS, e a tela diz isso quando elas não são
 * o mês inteiro (o aviso `truncation-warning` em `MonthlyClosing`, que compara
 * `total` com o que veio): não há endpoint de
 * agregado por etapa, e inventar um número que parecesse ser do mês inteiro
 * quando é só da página seria pior do que não mostrá-lo. A tela pede o mês
 * inteiro numa página só (o universo é de dezenas de parceiros, não milhares),
 * então na prática os dois coincidem — mas o dia em que não coincidirem, o
 * rótulo continua verdadeiro.
 */
export function summarizeStages(items: StatementListItem[]): StageSummary[] {
  const notClosedRows = items.filter((item) =>
    (NOT_CLOSED_STATUSES as readonly StatementStatus[]).includes(item.status),
  )
  const notClosedCard: StageSummary = {
    status: NOT_CLOSED_STAGE_KEY,
    label: 'Não fechados',
    statuses: NOT_CLOSED_STATUSES,
    count: notClosedRows.length,
    totalCents: notClosedRows.reduce((sum, row) => sum + row.totalDueCents, 0),
  }

  const stageCards = CLOSING_STAGES.map(({ status, label }) => {
    const rows = items.filter((item) => item.status === status)
    return {
      status,
      label,
      statuses: [status] as const,
      count: rows.length,
      totalCents: rows.reduce((sum, row) => sum + row.totalDueCents, 0),
    }
  })

  return [notClosedCard, ...stageCards]
}

export interface ActionAvailability {
  enabled: boolean
  /** Por que não, em texto que o operador lê. Vazio quando `enabled`. */
  reason: string
}

/**
 * Se uma ação cabe na seleção inteira.
 *
 * **Todos ou nenhum**, que é o requisito: uma ação disponível numa seleção
 * mista aplicaria a parte que cabe e recusaria o resto, e o operador teria
 * pedido uma coisa e recebido outra. O motivo volta junto porque "desabilitado
 * sem explicação" é o que faz alguém concluir que a tela está quebrada.
 */
export function availabilityFor(
  action: BatchStatementAction,
  selected: StatementListItem[],
): ActionAvailability {
  if (selected.length === 0) {
    return { enabled: false, reason: 'Selecione ao menos um extrato.' }
  }
  if (selected.length > STATEMENT_BATCH_LIMIT) {
    return {
      enabled: false,
      reason: `Selecione no máximo ${STATEMENT_BATCH_LIMIT} extratos por vez.`,
    }
  }

  const legal = LEGAL_FROM[action]
  const blocking = selected.filter((item) => !legal.includes(item.status))
  if (blocking.length === 0) {
    return { enabled: true, reason: '' }
  }

  const quoted = (status: StatementStatus) => `"${STATUS_REASON_LABELS[status]}"`
  const statuses = [...new Set(blocking.map((item) => item.status))]
  return {
    enabled: false,
    reason:
      `${blocking.length} ${blocking.length === 1 ? 'extrato selecionado está' : 'extratos selecionados estão'} ` +
      `em ${statuses.map(quoted).join(', ')}, e esta ação só vale a partir de ${legal.map(quoted).join(' ou ')}.`,
  }
}

/**
 * O status no singular, para a frase de `availabilityFor` — o operador lê isto
 * (dica do botão e `sr-only`), então nunca o valor cru da API (`IN_REVIEW`).
 * Os rótulos de `CLOSING_STAGES` são de cartão, no plural ("Aprovados"), e
 * "está em Aprovados" não é uma frase.
 */
const STATUS_REASON_LABELS: Record<StatementStatus, string> = {
  OPEN: 'Em aberto',
  CLOSED: 'Fechado',
  PENDING_ATTACHMENT: 'Aguardando NF',
  SUBMITTED: 'NF recebida',
  IN_REVIEW: 'Em análise',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  PAID: 'Pago',
}

/**
 * O que a verificação de bloqueio de aprovação precisa saber sobre um
 * extrato — nunca o objeto inteiro. `StatementListItem` (MonthlyClosing) e
 * `ApprovalCandidate` (BatchConfirmDialog, usado também por PartnerDetails)
 * satisfazem este tipo igual, estruturalmente.
 */
export interface ApprovalBlockerInput {
  hasAttachment?: boolean
  billedTo?: BilledTo | null
}

/**
 * O que impede a APROVAÇÃO de um extrato, além do status.
 *
 * São exigências do processo financeiro: aprovar libera pagamento, e pagar sem
 * saber para qual CNPJ ou sem a nota é o erro que não tem volta. A tela as
 * confere ANTES do pedido, para o operador ver o bloqueio sem tentar. O servidor
 * também recusa as duas — `STATEMENT_ATTACHMENT_REQUIRED` (PP-64) e
 * `STATEMENT_BILLED_TO_UNDEFINED` (ADR-0026), traduzidos em
 * `batch-transition-error.ts` — para o pedido que chega sem passar por aqui.
 */
export function approvalBlockersFor(item: ApprovalBlockerInput): string[] {
  const blockers: string[] = []
  // `=== false`, nunca `!item.hasAttachment`: o campo é opcional no tipo
  // porque um cliente velho pode estar lendo uma resposta sem ele, e tratar
  // `undefined` como "não tem" bloquearia toda aprovação contra um servidor
  // que simplesmente não manda o campo. Ausente significa "não sei", e não se
  // bloqueia o operador por uma coisa que não se sabe.
  if (item.hasAttachment === false) {
    blockers.push('sem nota fiscal')
  }
  // Aqui é o contrário, e de propósito: `billedTo` é `null` EXPLÍCITO quando o
  // servidor não conseguiu resolver — ele nunca escolhe entre duas emissoras.
  // Um `null` é a resposta "não há CNPJ", não uma ausência de informação.
  if (item.billedTo === null) {
    blockers.push('sem CNPJ de faturamento')
  }
  return blockers
}

/** A rejeição de um extrato, como a lista a apresenta (PP-339). */
export interface StatementRejection {
  reason: string
  /**
   * ISO de quando foi rejeitado: o `statusChangedAt` da linha, que num
   * `REJECTED` é o momento da rejeição. A API não registra QUEM rejeitou
   * (contrato de `reason` em `StatementListItemDto`, catalog-apps#473), então
   * não há autor para mostrar.
   */
  rejectedAt: string
}

/**
 * O motivo da rejeição de uma linha da lista — ou `null` quando não há o que
 * mostrar.
 *
 * Só para `REJECTED`: o servidor apaga o motivo quando o extrato sai da
 * rejeição, mas a linha em cache pode ainda carregá-lo por um instante depois
 * de uma nova NF, e um "motivo" ao lado de "NF recebida" seria falso. E só com
 * texto: contra uma API que ainda não devolve o campo na lista, a ausência é
 * "não sei", e a linha fica como sempre foi.
 *
 * A precedência entre `reason` e `rejectionReason` é a de `rejectionReasonOf`
 * (página do parceiro), chamada daqui e não reescrita — as duas telas não podem
 * mostrar textos diferentes para o mesmo extrato.
 */
export function rejectionOf(
  item: Pick<StatementListItem, 'status' | 'reason' | 'rejectionReason' | 'statusChangedAt'>,
): StatementRejection | null {
  if (item.status !== 'REJECTED') return null
  const reason = (rejectionReasonOf(item) ?? '').trim()
  if (!reason) return null
  return { reason, rejectedAt: item.statusChangedAt }
}

/**
 * "Parado há" — dias inteiros desde `statusChangedAt` até agora.
 *
 * `now` é parâmetro, não `new Date()` direto no corpo, para o teste fixar o
 * relógio sem mexer em `Date` global.
 */
export function daysSince(iso: string, now: Date = new Date()): number {
  const diffMs = now.getTime() - new Date(iso).getTime()
  return Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)))
}

/** O texto de "Parado há" — "hoje" no dia da própria mudança, nunca "há 0 dias". */
export function formatDaysSince(iso: string, now: Date = new Date()): string {
  const days = daysSince(iso, now)
  if (days === 0) return 'hoje'
  return `há ${days} dia${days === 1 ? '' : 's'}`
}

/** Formata um CNPJ cru (`11222333000181`) — a API nunca o envia formatado. */
export function formatCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length !== 14) return raw
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`
}

/**
 * O endereço do Extrato Detalhado daquele parceiro e mês, só com os consumidos
 * — ou `null` quando a linha não traz o parceiro.
 *
 * O id sai de `establishment.id`, que é o que `GET /statements` devolve. `null`
 * e não um endereço pela metade: `establishment=undefined` chega ao destino
 * como um filtro de parceiro preenchido com o texto "undefined".
 */
export function detailedStatementPath(
  item: Pick<StatementListItem, 'establishment' | 'period'>,
): string | null {
  const establishmentId = item.establishment?.id
  if (!establishmentId) return null
  const params = new URLSearchParams({
    establishment: establishmentId,
    period: item.period,
    status: 'CONSUMED',
  })
  return `/financeiro/detalhado?${params.toString()}`
}
