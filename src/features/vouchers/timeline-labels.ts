import type {
  NotificationStatus,
  TimelineItem,
  TimelineKind,
  TseState,
} from './types/voucher.types'

export const TIMELINE_KIND_LABELS: Record<TimelineKind, string> = {
  ISSUED: 'Emitido',
  READ: 'Lido',
  RESERVED: 'Reservado',
  CONSUMED: 'Consumido',
  CONSUMPTION_REATTRIBUTED: 'Consumo reatribuído',
  REVERTED: 'Revertido',
  EXPIRED: 'Expirado',
  CANCELLED: 'Cancelado',
  REJECTED: 'Recusado',
}

const REASON_LABELS: Record<string, string> = {
  TSE_REVERSED: 'estornado no TSE',
  TSE_INVALIDATED: 'invalidado no TSE',
  TSE_DELETED: 'removido no TSE',
  // `voucher.cancelled` v2 (PP-131/PP-145): os cancelamentos feitos no Elo.
  ELO_CANCELLED: 'cancelado pela central',
  ELO_REPLACED: 'substituído pela central',
  // `voucher.reverted` leva `reason: 'TTL_EXPIRED'` (a reserva venceu e o voucher voltou a disponível).
  TTL_EXPIRED: 'a reserva expirou',
}

/** Os valores de `ValidationOutcome` da API. `SUCCESS` não aparece: é o caso normal. */
const OUTCOME_LABELS: Record<string, string> = {
  ALREADY_CONSUMED: 'já consumido',
  EXPIRED: 'expirado',
  WRONG_ESTABLISHMENT: 'estabelecimento incorreto',
  UNKNOWN_CODE: 'código desconhecido',
  BLOCKED: 'bloqueado',
}

/** Rótulo do CONSUMED deslocado por uma reatribuição (ADR-0011), distinto do consumo vigente. */
export const SUPERSEDED_CONSUMED_LABEL = 'Consumo substituído'

/**
 * Só `superseded === true` conta como substituído. Compatibilidade defensiva:
 * a API anterior ao campo não o manda, e o item sem ele é tratado como
 * `superseded: false` (o comportamento de antes), sem quebrar.
 */
export function isSuperseded(item: TimelineItem): boolean {
  return item.kind === 'CONSUMED' && item.superseded === true
}

/** O rótulo do evento, com o motivo/resultado quando há algo a dizer. Código desconhecido aparece cru. */
export function describeTimelineItem(item: TimelineItem): string {
  const label = isSuperseded(item)
    ? SUPERSEDED_CONSUMED_LABEL
    : (TIMELINE_KIND_LABELS[item.kind] ?? item.kind)
  const outcome = item.outcome && item.outcome !== 'SUCCESS' ? item.outcome : null
  const detail =
    (item.reason && (REASON_LABELS[item.reason] ?? item.reason)) ||
    (outcome && (OUTCOME_LABELS[outcome] ?? outcome)) ||
    null
  return detail ? `${label} — ${detail}` : label
}

export const TSE_STATE_LABELS: Record<TseState, string> = {
  MIRRORED: 'Espelhado do TSE',
  WRITTEN: 'Gravado no TSE',
  PENDING: 'Pendente',
  SKIPPED: 'Não enviado',
  FAILED: 'Falhou',
  NOT_APPLICABLE: 'Não se aplica',
}

export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  SENT: 'Enviado',
  FAILED: 'Falhou',
  SKIPPED_NO_CONTACT: 'Sem contato',
  SKIPPED_DISABLED: 'Envio desligado',
}

export const METHOD_LABELS = { QR: 'QR Code', CODE: 'Código', MANUAL: 'Manual' } as const

export const TSE_BAIXA_METHOD_LABEL = 'Baixa no TSE'

/**
 * Baixa feita no TSE e refletida aqui: um CONSUMED sem ator e com
 * `method: 'MANUAL'`. Regra única, usada pelo cartão de consumo do detalhe e
 * pelo item da linha do tempo.
 *
 * Contrato do backend (catalog-apps, `apps/voucher-api/src`) de que ela
 * depende — nenhum teste daqui o garante:
 *  - `validation/process-validation.service.ts:199-210`: todo consumo de
 *    balcão cria o `ValidationEvent` com `actorUserId: claims.sub`, sempre;
 *  - `voucher/sync-issue-voucher.service.ts` (`consumeFromTse`): a baixa vinda
 *    do TSE cria o `ValidationEvent` com `method: 'MANUAL'`, sem ator e com
 *    `offline: false` (o default) — e é o único outro criador de `CONSUME`;
 *  - `voucher/timeline/voucher-timeline.ts` (`restrictForPartner`): só os
 *    marcos ISSUED/REVERTED/EXPIRED/CANCELLED são anonimizados; o CONSUMED
 *    do próprio balcão chega ao parceiro com o ator.
 * Se qualquer um mudar (ex.: CONSUMED anonimizado para o parceiro), esta
 * regra passa a rotular consumo de balcão como baixa no TSE.
 */
export function isTseBaixa(item: TimelineItem): boolean {
  return item.kind === 'CONSUMED' && !item.actor && item.method === 'MANUAL'
}

/**
 * O método para exibição: "Baixa no TSE" na baixa do TSE; null sem método;
 * método desconhecido aparece cru.
 */
export function describeConsumptionMethod(item: TimelineItem): string | null {
  if (!item.method) return null
  if (isTseBaixa(item)) return TSE_BAIXA_METHOD_LABEL
  return METHOD_LABELS[item.method] ?? item.method
}

/** O ator para exibição: sem nome, não mostra o UUID cru — ele vai no `title`, para suporte. */
export function describeActor(actor: { id: string; name: string | null }): {
  text: string
  title?: string
} {
  const name = actor.name?.trim()
  return name ? { text: name } : { text: 'Usuário não identificado', title: actor.id }
}
