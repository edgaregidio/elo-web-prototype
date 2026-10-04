import type { SyncConfigView, SyncFilterDocument } from './types/sync-config.types'

export type ListDimension = 'tenants' | 'units' | 'partners'

export const EMPTY_SYNC_FILTER: SyncFilterDocument = {
  tenants: [],
  units: [],
  partners: [],
  giftTypes: {},
}

function byNumericId(a: string, b: string): number {
  return Number(a) - Number(b) || a.localeCompare(b)
}

function normalizeIds(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort(byNumericId)
}

const CANONICAL_ID = /^(?:0|[1-9][0-9]*)$/

/**
 * Um id do TSE na grafia canônica do gav-tse (dígitos, sem zero à esquerda,
 * inteiro seguro); número também vale — é a grafia de SAÍDA do schema dele.
 * Qualquer outra coisa (`'0153'`, `' 153'`, `1e21`) é `null`: duas grafias do
 * mesmo id fariam a tela ver diferença onde não há.
 */
export function canonicalId(value: unknown): string | null {
  const id = typeof value === 'number' ? String(value) : value
  if (typeof id !== 'string' || !CANONICAL_ID.test(id)) return null
  return Number.isSafeInteger(Number(id)) ? id : null
}

function parseIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const ids = value.map(canonicalId)
  if (!ids.every((id): id is string => id !== null)) return null
  // Sem repetições: um id duplicado viraria duas etiquetas com a mesma chave.
  return [...new Set(ids)]
}

/**
 * Um documento a partir de algo que só se SUPÕE ser um — a resposta de um
 * contrato ainda não confirmado, ou o que ficou guardado no navegador.
 *
 * ESTRITO de propósito: qualquer dimensão ausente ou de outro tipo devolve
 * `null`, nunca o vazio. No gav-tse vazio é TODOS — completar um campo que
 * não veio faria a tela mostrar "sem restrição" para um filtro que existe, e
 * um salvar seguinte apagaria a restrição real.
 */
export function parseDocument(raw: unknown): SyncFilterDocument | null {
  if (typeof raw !== 'object' || raw === null) return null
  const doc = raw as Record<string, unknown>
  const tenants = parseIds(doc.tenants)
  const units = parseIds(doc.units)
  const partners = parseIds(doc.partners)
  if (!tenants || !units || !partners) return null
  if (typeof doc.giftTypes !== 'object' || doc.giftTypes === null) return null
  if (Array.isArray(doc.giftTypes)) return null
  const giftTypes: Record<string, string[]> = {}
  for (const [partner, types] of Object.entries(doc.giftTypes)) {
    const parsed = parseIds(types)
    if (!parsed || canonicalId(partner) === null) return null
    giftTypes[partner] = parsed
  }
  return { tenants, units, partners, giftTypes }
}

/**
 * Forma canônica para COMPARAR documentos: ids sem repetição e ordenados,
 * chaves de `giftTypes` ordenadas. A ordem em que o operador clicou não é
 * uma mudança de configuração.
 */
export function normalizeDocument(doc: SyncFilterDocument): SyncFilterDocument {
  const giftTypes: Record<string, string[]> = {}
  for (const partner of Object.keys(doc.giftTypes).sort(byNumericId)) {
    giftTypes[partner] = normalizeIds(doc.giftTypes[partner])
  }
  return {
    tenants: normalizeIds(doc.tenants),
    units: normalizeIds(doc.units),
    partners: normalizeIds(doc.partners),
    giftTypes,
  }
}

export function documentsEqual(a: SyncFilterDocument, b: SyncFilterDocument): boolean {
  return JSON.stringify(normalizeDocument(a)) === JSON.stringify(normalizeDocument(b))
}

/** O documento que o servidor tem como rascunho: o salvo, ou o publicado se não há rascunho. */
export function serverDraftDocument(view: SyncConfigView | undefined): SyncFilterDocument {
  return view?.draft?.document ?? view?.published?.document ?? EMPTY_SYNC_FILTER
}

/** O que uma escrita supõe do servidor: o rascunho visto e, se importa, a versão publicada. */
export interface ExpectedServerState {
  draft: SyncFilterDocument
  publishedVersion?: number | null
}

/**
 * Se o servidor ainda é o que a escrita supõe. A MESMA regra para salvar,
 * abrir/confirmar o processamento e reenviar — um lugar só para elas não
 * divergirem. (Mitigação no cliente: o conserto é uma pré-condição no
 * backend, que o contrato do PP-234 ainda não define.)
 */
export function serverMatches(fresh: SyncConfigView, expected: ExpectedServerState): boolean {
  if (!documentsEqual(serverDraftDocument(fresh), expected.draft)) return false
  if (expected.publishedVersion === undefined) return true
  return (fresh.published?.version ?? null) === expected.publishedVersion
}

/**
 * Os TRÊS estados que a tela distingue (mais o "nada ainda"):
 *
 * - `unsaved`: a tela difere do rascunho salvo. Nada foi salvo, nada aplicado.
 * - `saved`: o rascunho salvo difere do publicado. Salvo, mas NÃO aplicado.
 * - `processed`: o rascunho é o próprio publicado. Foi processado.
 * - `empty`: nem rascunho nem versão publicada no servidor.
 *
 * A comparação é por CONTEÚDO, não por "existe rascunho": um rascunho salvo
 * idêntico ao publicado não tem nada a processar.
 */
export type DraftState = 'unsaved' | 'saved' | 'processed' | 'empty'

export function deriveDraftState(
  view: SyncConfigView | undefined,
  working: SyncFilterDocument,
): DraftState {
  if (!documentsEqual(working, serverDraftDocument(view))) return 'unsaved'
  if (!view?.published) return view?.draft ? 'saved' : 'empty'
  if (view.draft && !documentsEqual(view.draft.document, view.published.document)) return 'saved'
  return 'processed'
}

export type PushStatus = 'success' | 'pending' | 'error'

export const UNCONFIRMED_PREFIX = 'UNCONFIRMED:'

/**
 * O gav-tse informa ter aplicada exatamente a versão publicada. É a
 * conferência ao vivo (`GET /tse/admin/sync-filter`) e vale por si: confirma
 * a versão mesmo sem linha de push para ela (versão anterior à tabela de
 * push, ou linha expurgada).
 */
function isPublishedApplied(view: SyncConfigView | undefined): boolean {
  const published = view?.published
  const applied = view?.appliedVersion ?? null
  // Só a MESMA versão confirma. Uma maior não é "aplicada e mais um pouco":
  // é o gav-tse rodando algo que esta tela não publicou (ver `isAppliedAhead`).
  return !!published && applied !== null && applied === published.version
}

/**
 * O gav-tse informa uma versão MAIS NOVA que a publicada — contador
 * reiniciado, banco restaurado, ou outra origem. Nunca é sucesso: é o
 * desalinhamento que esta epic existe para mostrar.
 */
export function isAppliedAhead(view: SyncConfigView | undefined): boolean {
  const published = view?.published
  const applied = view?.appliedVersion ?? null
  return !!published && applied !== null && applied > published.version
}

/**
 * Há versão publicada sem push registrado para ela — nenhum push, ou só o de
 * uma versão anterior — e o gav-tse ainda não a confirma: o evento está na
 * fila e o consumidor ainda não gravou.
 */
export function isAwaitingPush(view: SyncConfigView | undefined): boolean {
  const published = view?.published
  if (!published || isPublishedApplied(view)) return false
  const push = view?.lastPush
  return !push || push.version < published.version
}

/** O último push registrado é o da versão publicada (ou posterior), não de uma anterior. */
export function isPushForPublished(view: SyncConfigView | undefined): boolean {
  const push = view?.lastPush
  const published = view?.published
  return !!push && (!published || push.version >= published.version)
}

/**
 * O push da versão publicada foi aceito (sem erro), mas o gav-tse informa
 * uma versão aplicada ANTERIOR. Logo depois do 202 isso é só o atraso de o
 * gav-tse recarregar; se persistir, é o desalinhamento que esta epic existe
 * para tornar visível. Versão aplicada desconhecida (`null`) não conta.
 */
export function isAppliedBehind(view: SyncConfigView | undefined): boolean {
  const published = view?.published
  const push = view?.lastPush
  const applied = view?.appliedVersion ?? null
  return (
    !!published &&
    !!push &&
    isPushForPublished(view) &&
    !push.error &&
    !!push.acceptedAt &&
    applied !== null &&
    applied < published.version
  )
}

/**
 * Status do push da versão PUBLICADA:
 *
 * - o gav-tse CONFIRMA a versão aplicada (`appliedVersion`): sucesso. A
 *   conferência ao vivo vence o que a linha de push disser — inclusive um
 *   `UNCONFIRMED:` que outra conferência, depois, resolveu;
 * - aguardando o push da versão publicada ({@link isAwaitingPush}): pendente.
 *   Um push antigo bem-sucedido NÃO vale pela versão nova;
 * - com push registrado para ela (campos de `SyncPolicyPush`): `error`
 *   preenchido é erro; aceito, mas com o gav-tse ainda numa versão anterior
 *   ({@link isAppliedBehind}), é pendente — segue o polling e, se não
 *   resolver, cai no corte de travado; aceito é sucesso; nada é pendente.
 *
 * `null` quando nunca houve publicação nem push.
 */
export function derivePushStatus(view: SyncConfigView | undefined): PushStatus | null {
  if (isPublishedApplied(view)) return 'success'
  // O gav-tse numa versão MAIS NOVA vem antes de "aguardando": esperar o push
  // da publicada não resolve um desalinhamento — investigar, sem polling.
  if (isAppliedAhead(view)) return 'error'
  if (isAwaitingPush(view)) return 'pending'
  const push = view?.lastPush
  if (!push || !isPushForPublished(view)) return null
  if (push.error) return 'error'
  // (Versão aplicada mais nova já saiu acima, como 'error'.)
  if (push.acceptedAt) return isAppliedBehind(view) ? 'pending' : 'success'
  return 'pending'
}

/**
 * Pendente há mais que isto desde que a tela o viu pela primeira vez nesta
 * sessão (saindo e voltando, o tempo fora também conta): travado — para o
 * polling e libera reprocessar. Acima dos ~30 min que um push pode levar
 * em retentativa normal (fila com backoff, gav-tse fora, rotação de token)
 * antes de ir à DLQ: liberar antes faria publicar uma versão nova com a
 * anterior ainda a caminho.
 */
export const PUSH_STUCK_AFTER_MS = 35 * 60_000

/**
 * Pendente, pela idade que o SERVIDOR carimbou, há mais que isto: travado
 * mesmo sem ter sido observado (tela aberta muito depois). Folgado de
 * propósito: compara relógio do servidor com o do navegador, e só um
 * desvio de mais de meia hora além do corte o faria disparar antes da hora.
 */
export const PUSH_STUCK_BY_SERVER_AGE_MS = 60 * 60_000

/**
 * A identidade do push pendente: a VERSÃO que está sendo empurrada. Não muda
 * quando a linha de push aparece para ela (aguardando → pendente) nem a cada
 * nova tentativa, então a contagem de travado não recomeça no meio. `null`
 * quando nada está pendente. Recebe o status já derivado.
 */
export function pendingPushKey(
  view: SyncConfigView | undefined,
  pushStatus: PushStatus | null,
): string | null {
  if (pushStatus !== 'pending') return null
  // Versão + quando foi publicada: um contador de versões reiniciado (banco
  // restaurado) não faz um push novo herdar a contagem de um antigo.
  const published = view?.published
  if (published) return `v${published.version}@${published.publishedAt}`
  const push = view?.lastPush
  return push ? `push:v${push.version}@${push.requestedAt}` : null
}

/**
 * O push está pendente há tempo demais. Sem este corte, um consumidor parado
 * deixaria a tela "Pendente" para sempre, consultando a API a cada poucos
 * segundos e sem deixar reprocessar.
 *
 * A medida principal usa SÓ o relógio do navegador: `watchingSince` é quando
 * esta tela viu este push pendente pela primeira vez, `observedAt` é o
 * instante da tentativa de leitura mais recente. Comparar com os carimbos do
 * servidor deslocaria o corte pelo desvio entre os relógios; isso só entra
 * no corte folgado de {@link PUSH_STUCK_BY_SERVER_AGE_MS}.
 */
export function isPushStuck(
  view: SyncConfigView | undefined,
  pushStatus: PushStatus | null,
  observedAt: number,
  watchingSince: number | null,
): boolean {
  if (pushStatus !== 'pending') return false
  if (watchingSince !== null && observedAt - watchingSince > PUSH_STUCK_AFTER_MS) return true
  // A idade carimbada pelo servidor só vale com ALGUM registro de push: sem
  // nenhum (versão anterior à tabela, linha expurgada) e com a versão
  // aplicada desconhecida, não há evidência de travamento — só o tempo
  // observado nesta tela decide.
  if (!view?.lastPush) return false
  const since = isAwaitingPush(view) ? view?.published?.publishedAt : view?.lastPush?.requestedAt
  const sinceMs = since ? Date.parse(since) : NaN
  return Number.isFinite(sinceMs) && observedAt - sinceMs > PUSH_STUCK_BY_SERVER_AGE_MS
}

/**
 * O erro do push é "aceito mas não conferido" (`UNCONFIRMED:`) — o único que
 * vale repetir. A recusa do gav-tse (400) é permanente: reenviar o mesmo
 * documento só queimaria versões novas com o mesmo desfecho.
 */
export function isPushUnconfirmed(
  view: SyncConfigView | undefined,
  pushStatus: PushStatus | null,
): boolean {
  return (
    pushStatus === 'error' &&
    isPushForPublished(view) &&
    (view?.lastPush?.error?.startsWith(UNCONFIRMED_PREFIX) ?? false)
  )
}

/**
 * Se dá para processar: um rascunho salvo e diferente do publicado, sem
 * problema apontado e sem nada que mande esperar ou investigar antes
 * (`blocked` — o push da versão anterior ainda a caminho, ou o gav-tse numa
 * versão mais nova que a publicada); ou repetir o envio da versão publicada
 * quando ele travou ou não foi conferido (`retryablePush`). Uma RECUSA do
 * gav-tse não se repete: pede um rascunho novo.
 */
export function processability(input: {
  state: DraftState
  valid: boolean
  retryablePush: boolean
  blocked: boolean
}): { canProcess: boolean; canRetryPush: boolean } {
  const { state, valid, retryablePush, blocked } = input
  const canRetryPush = state === 'processed' && retryablePush
  const canProcessDraft = state === 'saved' && !blocked
  return { canRetryPush, canProcess: valid && (canProcessDraft || canRetryPush) }
}

/** Desde quando ESTA tela vê um push pendente (relógio do navegador), e qual. */
export interface PendingWatch {
  key: string
  since: number
}

/**
 * O push da versão publicada ainda está a caminho (pendente e não travado) —
 * a regra do polling, num lugar só com o `deriveScreenStatus`.
 */
export function pushInFlightOf(
  view: SyncConfigView | undefined,
  observedAt: number,
  watch: PendingWatch | null,
  /** `false` enquanto os dados são só os do cache (antes da primeira leitura da tela). */
  stuckAllowed = true,
): { pushStatus: PushStatus | null; key: string | null; stuck: boolean; inFlight: boolean } {
  const pushStatus = derivePushStatus(view)
  const key = pendingPushKey(view, pushStatus)
  const watchingSince = key !== null && watch?.key === key ? watch.since : null
  const stuck = stuckAllowed && isPushStuck(view, pushStatus, observedAt, watchingSince)
  return { pushStatus, key, stuck, inFlight: pushStatus === 'pending' && !stuck }
}

export interface ScreenStatus {
  state: DraftState
  issues: SyncFilterIssue[]
  pushStatus: PushStatus | null
  stuck: boolean
  /** O gav-tse recusou a versão publicada (erro que não é `UNCONFIRMED:`). */
  pushRejected: boolean
  /**
   * Um push REGISTRADO da versão publicada ainda a caminho: bloqueia
   * processar outra versão. (O polling usa `pushInFlightOf().inFlight`, que
   * também vale sem registro de push.)
   */
  blocksProcessing: boolean
  /** Publicada sem push registrado para ela (ver `isAwaitingPush`). */
  awaitingPush: boolean
  /** A linha de push é DA versão publicada (não de uma anterior). */
  pushForPublished: boolean
  /** O erro do push é "aceito mas não conferido" (`UNCONFIRMED:`). */
  pushUnconfirmed: boolean
  /** Identidade do push pendente (ver `pendingPushKey`); `null` sem pendência. */
  pendingKey: string | null
  appliedBehind: boolean
  /** O gav-tse informa uma versão mais nova que a publicada (ver `isAppliedAhead`). */
  appliedAhead: boolean
  canProcess: boolean
  canRetryPush: boolean
}

/**
 * Tudo o que a tela deriva de uma resposta, num lugar só — para o render e
 * para a conferência com os dados recém-lidos antes de processar, que não
 * podem discordar entre si.
 */
export function deriveScreenStatus(
  view: SyncConfigView | undefined,
  working: SyncFilterDocument,
  observedAt: number,
  watch: PendingWatch | null,
  stuckAllowed = true,
): ScreenStatus {
  const state = deriveDraftState(view, working)
  const issues = validateDocument(working)
  const {
    pushStatus,
    key,
    stuck,
    inFlight: pushInFlight,
  } = pushInFlightOf(view, observedAt, watch, stuckAllowed)
  const unconfirmed = isPushUnconfirmed(view, pushStatus)
  const appliedAhead = isAppliedAhead(view)
  // Bloqueia processar OUTRA versão enquanto um push está a caminho — desde
  // que exista ALGUM registro de push (inclusive o de uma versão anterior):
  // ele prova que a fila funciona, então esperar o da versão nova é real.
  // Sem registro nenhum (histórico anterior à tabela, linhas expurgadas) e
  // com a versão aplicada desconhecida, não há evidência do que esperar: o
  // polling segue, mas um rascunho corrigido pode ser processado.
  const blocksProcessing = pushInFlight && view?.lastPush != null
  return {
    state,
    issues,
    pushStatus,
    stuck,
    pushRejected: pushStatus === 'error' && !unconfirmed && !appliedAhead,
    blocksProcessing,
    awaitingPush: isAwaitingPush(view),
    pushForPublished: isPushForPublished(view),
    pushUnconfirmed: unconfirmed,
    pendingKey: key,
    appliedBehind: isAppliedBehind(view),
    appliedAhead,
    ...processability({
      state,
      valid: issues.length === 0,
      // Com o gav-tse numa versão mais nova, reenviar a publicada poria uma
      // configuração antiga por cima da que roda: investigar antes.
      retryablePush: (stuck || unconfirmed) && !appliedAhead,
      // Com o gav-tse numa versão mais nova, nem rascunho novo: investigar antes.
      blocked: blocksProcessing || appliedAhead,
    }),
  }
}

/**
 * Um estreitamento em relação ao que está PUBLICADO:
 *
 * - `restricted`: a dimensão era "tudo" e passa a ter lista — tudo o que
 *   não está em `ids` sai;
 * - `removed`: `ids` estavam na lista publicada e saem.
 *
 * Em `giftTypes`, `partner` diz de qual parceiro são os tipos.
 */
export interface Narrowing {
  dimension: ListDimension | 'giftTypes'
  kind: 'restricted' | 'removed'
  ids: string[]
  partner?: string
}

function narrowList(
  dimension: Narrowing['dimension'],
  before: readonly string[] | undefined,
  after: readonly string[] | undefined,
  partner?: string,
): Narrowing | null {
  const next = after ?? []
  // Sem lista depois = tudo entra: alargar não é estreitar.
  if (next.length === 0) return null
  if (before === undefined || before.length === 0) {
    return { dimension, kind: 'restricted', ids: normalizeIds(next), partner }
  }
  const kept = new Set(next)
  const removed = before.filter((id) => !kept.has(id))
  return removed.length > 0
    ? { dimension, kind: 'removed', ids: normalizeIds(removed), partner }
    : null
}

/**
 * O que a mudança tira do Elo em relação à versão PUBLICADA — a única cujos
 * dados já foram sincronizados. Sem versão publicada não há base de
 * comparação e nada é reportado.
 *
 * Não sabemos se o Elo tem dados de fato para cada id (isso exigiria uma
 * consulta que o PP-234 não expõe): estar na versão publicada é a
 * aproximação. O aviso é sobre a LIMPEZA continuar manual, e vale igual.
 */
export function findNarrowing(
  published: SyncFilterDocument | null | undefined,
  next: SyncFilterDocument,
): Narrowing[] {
  if (!published) return []

  const result: Narrowing[] = []
  for (const dimension of ['tenants', 'units', 'partners'] as const) {
    const narrowing = narrowList(dimension, published[dimension], next[dimension])
    if (narrowing) result.push(narrowing)
  }

  const nextPartners = new Set(next.partners)
  const publishedPartners = new Set(published.partners)
  for (const partner of Object.keys(next.giftTypes).sort(byNumericId)) {
    // Parceiro que já não sincronizava (antes) ou que sai inteiro (depois)
    // não tem tipos a estreitar: o segundo caso já aparece em `partners`.
    const syncedBefore = publishedPartners.size === 0 || publishedPartners.has(partner)
    const syncsAfter = nextPartners.size === 0 || nextPartners.has(partner)
    if (!syncedBefore || !syncsAfter) continue
    const narrowing = narrowList(
      'giftTypes',
      published.giftTypes[partner],
      next.giftTypes[partner],
      partner,
    )
    if (narrowing) result.push(narrowing)
  }
  return result
}

/**
 * Um ALARGAMENTO para "tudo" em relação ao publicado: a dimensão tinha lista
 * e fica vazia — que no gav-tse quer dizer TODOS, não nenhum. Em `giftTypes`,
 * a restrição de um parceiro sincronizado é retirada e ele passa a trazer
 * todos os tipos. É o caso perigoso de "tirei o último item": acrescentar
 * ids a uma lista também alarga, mas é exatamente o que parece.
 */
export interface Widening {
  dimension: ListDimension | 'giftTypes'
  partner?: string
}

export function findWidening(
  published: SyncFilterDocument | null | undefined,
  next: SyncFilterDocument,
): Widening[] {
  // Primeira publicação: o que roda hoje é o filtro de ambiente, que a tela
  // não conhece — cada dimensão vazia PASSA a ser "todos", e isso é dito.
  if (!published) {
    return (['tenants', 'units', 'partners'] as const)
      .filter((dimension) => next[dimension].length === 0)
      .map((dimension) => ({ dimension }))
  }

  const result: Widening[] = []
  for (const dimension of ['tenants', 'units', 'partners'] as const) {
    if (published[dimension].length > 0 && next[dimension].length === 0) result.push({ dimension })
  }

  const nextPartners = new Set(next.partners)
  for (const partner of Object.keys(published.giftTypes).sort(byNumericId)) {
    const syncsAfter = nextPartners.size === 0 || nextPartners.has(partner)
    if (syncsAfter && !(partner in next.giftTypes)) {
      result.push({ dimension: 'giftTypes', partner })
    }
  }
  return result
}

export type SyncFilterIssue =
  | { kind: 'emptyGiftTypes'; partner: string }
  | { kind: 'giftTypesPartnerNotListed'; partner: string }

/**
 * As regras do schema estrito do gav-tse que dá para checar sem o TSE. O
 * backend revalida no "Processar" (422); conferir aqui só evita salvar um
 * rascunho que já se sabe que não vai processar.
 */
export function validateDocument(doc: SyncFilterDocument): SyncFilterIssue[] {
  const issues: SyncFilterIssue[] = []
  const partners = new Set(doc.partners)
  for (const [partner, types] of Object.entries(doc.giftTypes)) {
    if (types.length === 0) issues.push({ kind: 'emptyGiftTypes', partner })
    if (partners.size > 0 && !partners.has(partner)) {
      issues.push({ kind: 'giftTypesPartnerNotListed', partner })
    }
  }
  return issues
}

export function addId(
  doc: SyncFilterDocument,
  dimension: ListDimension,
  id: string,
): SyncFilterDocument {
  if (doc[dimension].includes(id)) return doc
  return { ...doc, [dimension]: [...doc[dimension], id] }
}

/**
 * Remover um parceiro leva junto a restrição de tipos dele — sempre, para o
 * resultado não depender da ordem das remoções. Com outros parceiros na
 * lista a chave órfã seria recusada pelo gav-tse; sem nenhum, a lista vazia
 * passa a ser TODOS, e o aviso de alargamento (`findWidening`) nomeia cada
 * parceiro que passa a trazer todos os tipos, para o operador decidir.
 */
export function removeId(
  doc: SyncFilterDocument,
  dimension: ListDimension,
  id: string,
): SyncFilterDocument {
  const next = { ...doc, [dimension]: doc[dimension].filter((item) => item !== id) }
  if (dimension === 'partners' && id in doc.giftTypes) {
    const giftTypes = { ...doc.giftTypes }
    delete giftTypes[id]
    next.giftTypes = giftTypes
  }
  return next
}

export function setPartnerGiftTypes(
  doc: SyncFilterDocument,
  partner: string,
  types: string[] | null,
): SyncFilterDocument {
  const giftTypes = { ...doc.giftTypes }
  if (types === null) delete giftTypes[partner]
  else giftTypes[partner] = types
  return { ...doc, giftTypes }
}

/**
 * Por que o "Processar" está (ou não) disponível, em uma frase — a MESMA
 * para a dica da tela e para o aviso da conferência antes de processar.
 */
export function processHint(status: ScreenStatus): string {
  const { state } = status
  if (state === 'unsaved') return 'Salve o rascunho antes de processar.'
  if (state === 'empty') {
    return 'Nada salvo ainda. Salvar agora grava o filtro vazio (que, publicado, sincroniza tudo) como rascunho.'
  }
  if (status.issues.length > 0) return 'Corrija os problemas apontados antes de processar.'
  if (status.appliedAhead) {
    return 'O gav-tse informa uma versão mais nova que a publicada: investigue antes de processar.'
  }
  if (state === 'saved' && status.blocksProcessing) {
    return 'O envio da versão anterior ainda está a caminho: aguarde o resultado antes de processar outra.'
  }
  if (state === 'processed' && status.pushRejected) {
    return 'O gav-tse recusou esta versão: corrija o rascunho, salve e processe uma versão nova.'
  }
  if (status.canRetryPush) {
    return 'O envio da versão publicada não foi aplicado: processe novamente para repetir.'
  }
  if (status.canProcess) return 'O rascunho salvo está pronto para ser processado.'
  return 'Nada a processar: a configuração salva já é a versão publicada.'
}
