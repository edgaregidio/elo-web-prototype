import type {
  SyncConfigPush,
  SyncConfigPushStatus,
  SyncConfigRemote,
  SyncConfigStatusResponse,
  SyncConfigView,
  SyncFilterDocument,
} from './types/sync-config.types'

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
 * As quatro dimensões a partir de algo que só se SUPÕE tê-las — a resposta
 * da API (o rascunho as traz achatadas, a versão publicada em `filter`) ou o
 * que ficou guardado no navegador. Outras chaves são ignoradas.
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
 * SÓ as quatro dimensões. O rascunho da API traz também `revision` e os
 * autores: nada disso pode ir no corpo do `PATCH` (chave desconhecida é 400)
 * nem entrar na edição local.
 */
export function toFilterBody(doc: SyncFilterDocument): SyncFilterDocument {
  return {
    tenants: doc.tenants,
    units: doc.units,
    partners: doc.partners,
    giftTypes: doc.giftTypes,
  }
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

/**
 * As quatro dimensões vazias: no gav-tse, admitir TODO o TSE. Publicar assim
 * exige `confirmUnfiltered: true` no `POST /process`.
 */
export function isUnfiltered(doc: SyncFilterDocument): boolean {
  return (
    doc.tenants.length === 0 &&
    doc.units.length === 0 &&
    doc.partners.length === 0 &&
    Object.keys(doc.giftTypes).length === 0
  )
}

/** O documento que o servidor tem como rascunho: o salvo, ou o publicado se não há rascunho. */
export function serverDraftDocument(view: SyncConfigView | undefined): SyncFilterDocument {
  if (view?.draft) return toFilterBody(view.draft)
  return view?.published?.filter ?? EMPTY_SYNC_FILTER
}

/**
 * O que uma escrita supõe do servidor: o rascunho visto e, se importa, a
 * revisão e a versão publicada.
 */
export interface ExpectedServerState {
  draft: SyncFilterDocument
  /** A `draft.revision` vista (`null` = sem rascunho). Ausente = não conferir. */
  draftRevision?: number | null
  publishedVersion?: number | null
}

/**
 * Se o servidor ainda é o que a escrita supõe — a MESMA regra para salvar e
 * para abrir/confirmar o processamento. No processar, a revisão conferida
 * também vai no `POST` (`draftRevision`), e o backend recusa com 409 o que
 * esta releitura não pegou; ela fica para avisar ANTES de abrir o modal e de
 * disparar.
 */
export function serverMatches(fresh: SyncConfigView, expected: ExpectedServerState): boolean {
  if (!documentsEqual(serverDraftDocument(fresh), expected.draft)) return false
  if (
    expected.draftRevision !== undefined &&
    (fresh.draft?.revision ?? null) !== expected.draftRevision
  ) {
    return false
  }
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
 * `unsaved` é da tela (a edição local, que o servidor não conhece), por
 * comparação de CONTEÚDO normalizado. `saved` x `processed` é do SERVIDOR
 * (`draftDiffersFromPublished`): é a mesma comparação que decide se o
 * `process` publica algo, e a tela não pode discordar dela.
 */
/**
 * Onde a tela ABRE (PP-345): o rascunho salvo, senão a versão publicada,
 * senão o filtro EM VIGOR no gav-tse (`remote.filter` — o do secret, antes
 * da primeira publicação), senão o vazio.
 *
 * Sem o terceiro degrau a tela de um Elo sem histórico abria VAZIA — e vazio
 * no gav-tse é TODOS: um "Salvar" desatento gravaria "sincronizar tudo" por
 * cima de um filtro que existe. `remote` tem de vir pareado com `view`
 * (`liveReadFor`); sem ele, o vazio continua sendo o que se mostra, com a
 * nota de que vazio é todos.
 *
 * É a referência de "não salvo" da tela, NÃO a base de concorrência das
 * escritas: essa continua sendo {@link serverDraftDocument} — o que o
 * servidor tem de fato.
 */
export function baselineDocument(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
): SyncFilterDocument {
  if (view?.draft || view?.published) return serverDraftDocument(view)
  return remote?.filter ?? EMPTY_SYNC_FILTER
}

/** A tela abriu no filtro em vigor lá, que esta tela nunca publicou (PP-345). */
export function opensOnInheritedFilter(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
): boolean {
  return !!view && !view.draft && !view.published && !!remote?.filter
}

/**
 * - `inherited` (PP-345): nada salvo nem publicado por esta tela, e ela mostra
 *   o filtro EM VIGOR no gav-tse — vigente lá, ainda não publicado daqui.
 * - `empty`: nada salvo, e não se sabe o que vigora lá.
 */
export type DraftState = 'unsaved' | 'saved' | 'processed' | 'inherited' | 'empty'

export function deriveDraftState(
  view: SyncConfigView | undefined,
  working: SyncFilterDocument,
  remote?: SyncConfigRemote | null,
): DraftState {
  if (!documentsEqual(working, baselineDocument(view, remote))) return 'unsaved'
  if (!view?.published) {
    if (view?.draft) return 'saved'
    return opensOnInheritedFilter(view, remote) ? 'inherited' : 'empty'
  }
  return view.draftDiffersFromPublished ? 'saved' : 'processed'
}

/**
 * A leitura ao vivo do `/status`, SÓ quando ela fala da mesma publicação que
 * `view` mostra; senão `null` — o mesmo "não se sabe" de um gav-tse
 * inalcançável.
 *
 * O backend julga a leitura (`matchesPublished`) contra a última versão
 * publicada NO MOMENTO do status, que é o `push.version` da MESMA resposta
 * (nulo = nada publicado). `GET /sync-config` e `GET /sync-config/status` são
 * consultas separadas, com cache e polling próprios: entre uma e outra, outra
 * aba ou outro superadmin pode ter publicado, e julgar a versão em vigor lá
 * contra a versão da tela seria comparar duas publicações diferentes — um
 * "contador atrás", um "diverge" ou um "em vigor" que não são verdade. Com as
 * versões diferentes, a tela relê a que estiver atrás (`SyncConfig.tsx`) e,
 * até lá, nada se afirma a partir da leitura ao vivo.
 *
 * Toda decisão e todo texto que usam a leitura ao vivo recebem o resultado
 * DESTA função, nunca o `remote` cru da resposta.
 */
export function liveReadFor(
  view: SyncConfigView | undefined,
  status: SyncConfigStatusResponse | null | undefined,
): SyncConfigRemote | null {
  if (!view || !status) return null
  return status.push.version === (view.published?.version ?? null) ? status.remote : null
}

/**
 * O gav-tse informa uma versão MAIS NOVA que a publicada — contador do Elo
 * atrás, banco restaurado, ou outra origem. Nunca é sucesso: é o
 * desalinhamento que esta epic existe para mostrar. Vem da leitura ao vivo
 * (`GET /sync-config/status`), pareada com `view` por {@link liveReadFor}.
 *
 * `matchesPublished: true` exclui (redundante com o pareamento, que já
 * garante que o backend julgou contra esta mesma versão: uma versão maior lá
 * nunca "confere"); fica como defesa.
 */
export function isAppliedAhead(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
): boolean {
  const published = view?.published
  const live = remote?.version ?? null
  return (
    !!published && live !== null && live > published.version && remote?.matchesPublished !== true
  )
}

/**
 * O gav-tse diz que o que vigora lá NÃO é a última versão publicada aqui
 * (outra versão, ou a mesma com outro conteúdo). Desconhecido (`null`:
 * inalcançável, lendo, nada publicado) não conta.
 */
export function isRemoteDivergent(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
): boolean {
  return !!view?.published && remote?.matchesPublished === false
}

/**
 * Pendente há mais que isto desde que a tela o viu pela primeira vez nesta
 * sessão (saindo e voltando, o tempo fora também conta): travado — para o
 * polling e libera o reenvio. O backend não distingue um `PENDING` em
 * retentativa de um que já foi para a DLQ (ele diz só que "mais de ~30 min é
 * DLQ"); liberar antes disso faria publicar uma versão nova com a anterior
 * ainda a caminho.
 */
export const PUSH_STUCK_AFTER_MS = 35 * 60_000

/**
 * Pendente, pela idade que o SERVIDOR carimbou (a publicação), há mais que
 * isto: travado mesmo sem ter sido observado (tela aberta muito depois).
 * Folgado de propósito: compara relógio do servidor com o do navegador, e só
 * um desvio de mais de meia hora além do corte o faria disparar antes da hora.
 */
export const PUSH_STUCK_BY_SERVER_AGE_MS = 60 * 60_000

/**
 * A identidade do push pendente: a VERSÃO publicada que está sendo empurrada,
 * com o instante da publicação — um contador de versões reiniciado (banco
 * restaurado) não faz um push novo herdar a contagem de um antigo. Não muda a
 * cada nova tentativa, então a contagem de travado não recomeça no meio.
 * `null` quando nada está pendente.
 */
export function pendingPushKey(view: SyncConfigView | undefined): string | null {
  if (view?.push.status !== 'PENDING') return null
  const published = view.published
  if (published) return `v${published.version}@${published.publishedAt}`
  return view.push.version !== null ? `push:v${view.push.version}` : null
}

/**
 * O push está `PENDING` há tempo demais — provavelmente na DLQ, que o backend
 * não expõe como status. Sem este corte, um consumidor parado deixaria a tela
 * "Pendente" para sempre, consultando a API a cada poucos segundos e sem
 * deixar reenviar.
 *
 * A medida principal usa SÓ o relógio do navegador: `watchingSince` é quando
 * esta tela viu este push pendente pela primeira vez, `observedAt` é o
 * instante da tentativa de leitura mais recente. Comparar com os carimbos do
 * servidor deslocaria o corte pelo desvio entre os relógios; isso só entra
 * no corte folgado de {@link PUSH_STUCK_BY_SERVER_AGE_MS}.
 */
export function isPushStuck(
  view: SyncConfigView | undefined,
  observedAt: number,
  watchingSince: number | null,
): boolean {
  if (view?.push.status !== 'PENDING') return false
  if (watchingSince !== null && observedAt - watchingSince > PUSH_STUCK_AFTER_MS) return true
  // Pela idade carimbada pelo servidor: a última tentativa registrada, se
  // houver; senão (o caso comum — a linha só é gravada quando o push
  // termina), a publicação.
  const since = view.push.requestedAt ?? view.published?.publishedAt
  const sinceMs = since ? Date.parse(since) : NaN
  return Number.isFinite(sinceMs) && observedAt - sinceMs > PUSH_STUCK_BY_SERVER_AGE_MS
}

/**
 * O que fazer com um push que não deu certo, pelo que o backend documenta
 * para cada desfecho (`SyncConfigPushDto` do voucher-api, PP-234). O
 * `status` sozinho não basta: dentro de `UNCONFIRMED` e de `STALE` há casos
 * de consertos OPOSTOS, e só o começo do `error` (motivos e diagnósticos com
 * grafia fixa lá — `UNCONFIRMED_REASONS`, `VERSÃO DE FORA`…) os separa.
 *
 * - `resend`: reenviar (`resync: true`) é o conserto — o `PENDING` travado
 *   (provavelmente na DLQ).
 * - `resendAfterCounter`: o contador de versões do Elo está ATRÁS do gav-tse
 *   (`VERSÃO DE FORA`, `COLISÃO DE VERSÃO`): reposicioná-lo (runbook) e só
 *   então reenviar — antes disso o gav-tse recusa de novo.
 * - `fixOrResend`: recusa `400` — corrigir o rascunho; ou, se o conserto foi
 *   do lado do TSE (o rascunho não muda), reenviar.
 * - `fixDraft`: recusa que o mesmo documento repete (`413`: estreitar) ou sem
 *   status legível — só um rascunho novo.
 * - `investigate`: NÃO reprocessar — deploy parcial do gav-tse
 *   (`filter_absent`), gav-tse inconsistente (404/versão menor/ilegível), uma
 *   versão desconhecida ABAIXO da última (o contador já está à frente), ou a
 *   conferência que nem leu (`verify_failed`: a leitura ao vivo diz o que
 *   vigora). Publicar de novo só empilharia versões.
 * - `null`: nada a recuperar (confirmado, a caminho, nada publicado).
 *
 * Um motivo que esta tela não reconhece cai em `investigate`: na dúvida, não
 * oferecer um reenvio que o backend pode estar mandando não fazer.
 */
export type PushRecovery =
  'resend' | 'resendAfterCounter' | 'fixOrResend' | 'fixDraft' | 'investigate' | null

/** Os diagnósticos em que o conserto é o contador do Elo (ver `sync-filter-push.service.ts`). */
const COUNTER_BEHIND = ['VERSÃO DE FORA', 'COLISÃO DE VERSÃO']
/** Abaixo da última do Elo: o contador NÃO está atrás — não mexer nele. */
const STRAY_VERSION = 'VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA'

export function pushRecovery(push: SyncConfigPush | undefined, stuck: boolean): PushRecovery {
  if (!push) return null
  const error = push.error ?? ''
  switch (push.status) {
    case 'PENDING':
      return stuck ? 'resend' : null
    case 'REJECTED':
      // `error` é `<status>: <mensagem do gav-tse>`.
      return error.startsWith('400:') ? 'fixOrResend' : 'fixDraft'
    case 'UNCONFIRMED':
      // `<motivo>: …`; só `superseded_by_unknown: VERSÃO DE FORA` é o contador.
      return error.startsWith('superseded_by_unknown: VERSÃO DE FORA')
        ? 'resendAfterCounter'
        : 'investigate'
    case 'STALE':
      // `409 <código>: <mensagem> (<o que a releitura mostrou>)`.
      if (error.includes(`(${STRAY_VERSION}`)) return 'investigate'
      return COUNTER_BEHIND.some((diagnosis) => error.includes(`(${diagnosis}`))
        ? 'resendAfterCounter'
        : 'investigate'
    default:
      return null
  }
}

/**
 * O conserto à luz da leitura AO VIVO: o gav-tse numa versão MAIOR que a
 * última publicada (`isAppliedAhead`) — que, sendo a última, não é do Elo — é
 * o `VERSÃO DE FORA` do backend, qualquer que seja o status registrado (um
 * `CONFIRMED` superado por uma escrita de fora, um `verify_failed` cuja
 * conferência o status agora faz, um `PENDING` travado que o gav-tse vai
 * recusar como obsoleto): reposicionar o contador e reenviar. Ficam como
 * estão o push ainda a caminho (o desfecho vem aí) e as recusas do DOCUMENTO
 * (`fixDraft`, `fixOrResend`), em que o documento também é o problema.
 */
function recoveryWithLiveRead(
  recovery: PushRecovery,
  appliedAhead: boolean,
  verifiedLive: boolean,
  inFlight: boolean,
): PushRecovery {
  if (inFlight) return recovery
  // A conferência só não LEU (`verify_failed`), e a leitura ao vivo — o
  // "confira à mão" que o backend manda — mostra a publicada em vigor: nada
  // a recuperar nem a investigar.
  if (verifiedLive) return null
  if (!appliedAhead) return recovery
  return recovery === 'fixDraft' || recovery === 'fixOrResend' ? recovery : 'resendAfterCounter'
}

/**
 * A leitura ao vivo mostra a ÚLTIMA versão publicada, com o mesmo conteúdo,
 * em vigor no gav-tse (`matchesPublished`, conferido contra a MESMA versão
 * que a tela tem — as duas consultas são independentes).
 */
function isLiveMatchingPublished(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
): boolean {
  const published = view?.published
  return !!published && remote?.matchesPublished === true && remote.version === published.version
}

/**
 * O push foi aceito (202) e só a CONFERÊNCIA falhou (`verify_failed`: o `GET`
 * nem leu — um 429 do limitador que ela divide com a tela, um timeout), e a
 * leitura ao vivo mostra a publicada em vigor: é a conferência que o backend
 * manda fazer à mão ("Confira GET /tse/admin/sync-filter"), feita. Os outros
 * motivos de `UNCONFIRMED` LERAM algo errado — uma leitura que agora confere
 * não os desfaz (o gav-tse discordando de si mesmo).
 */
export function isVerifiedLive(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
): boolean {
  return (
    view?.push.status === 'UNCONFIRMED' &&
    (view.push.error ?? '').startsWith('verify_failed:') &&
    isLiveMatchingPublished(view, remote)
  )
}

/**
 * O começo da nota que o backend acrescenta ao `error` de um 202 de corpo
 * ilegível (`BACKFILL_JOBS_UNKNOWN_NOTE`, documentada no `backfillJobs` do
 * `SyncConfigPushDto`) — num `CONFIRMED` OU num `UNCONFIRMED` (`<motivo>: … ·
 * backfillJobs DESCONHECIDOS…`).
 */
const BACKFILL_JOBS_UNKNOWN = 'backfillJobs DESCONHECIDOS'

/**
 * O gav-tse aceitou (202), mas os ids dos jobs de backfill desse aceite se
 * perderam — o backend manda conferir à mão se o backfill começou. Num
 * `CONFIRMED`, todo `error` é essa ressalva (o 202 de corpo ilegível, ou o
 * aceite reconhecido num 409 — o 202 original perdido); num `UNCONFIRMED`,
 * ela vem anexada ao motivo, e sobrevive à leitura ao vivo que resolve o
 * motivo (`verify_failed` em vigor): a conferência resolvida não traz os ids
 * de volta.
 */
export function hasBackfillCaveat(push: SyncConfigPush | undefined): boolean {
  const error = push?.error
  if (!error) return false
  if (push.status === 'CONFIRMED') return true
  return push.status === 'UNCONFIRMED' && error.includes(BACKFILL_JOBS_UNKNOWN)
}

/** Os consertos que passam por reenviar a versão publicada (`resync: true`). */
const RESENDABLE: ReadonlySet<PushRecovery> = new Set<PushRecovery>([
  'resend',
  'resendAfterCounter',
  'fixOrResend',
])

/**
 * Se dá para processar: um rascunho salvo e diferente do publicado, sem
 * problema apontado e sem o push da versão anterior ainda a caminho
 * (`blocked`); ou reenviar a versão publicada quando o reenvio é o conserto
 * documentado (`retryablePush`, ver {@link pushRecovery}) — o que exige um
 * rascunho no servidor (`hasDraft`): o `POST` publica o rascunho da revisão
 * conferida.
 */
export function processability(input: {
  state: DraftState
  valid: boolean
  retryablePush: boolean
  blocked: boolean
  hasDraft: boolean
}): { canProcess: boolean; canRetryPush: boolean } {
  const { state, valid, retryablePush, blocked, hasDraft } = input
  const canRetryPush = state === 'processed' && retryablePush && hasDraft
  const canProcessDraft = state === 'saved' && !blocked && hasDraft
  return { canRetryPush, canProcess: valid && (canProcessDraft || canRetryPush) }
}

/** Desde quando ESTA tela vê um push pendente (relógio do navegador), e qual. */
export interface PendingWatch {
  key: string
  since: number
}

/**
 * O push da versão publicada ainda está a caminho (`PENDING` e não travado) —
 * a regra do polling, num lugar só com o `deriveScreenStatus`.
 */
export function pushInFlightOf(
  view: SyncConfigView | undefined,
  observedAt: number,
  watch: PendingWatch | null,
  /** `false` enquanto os dados são só os do cache (antes da primeira leitura da tela). */
  stuckAllowed = true,
): { key: string | null; stuck: boolean; inFlight: boolean } {
  const key = pendingPushKey(view)
  const watchingSince = key !== null && watch?.key === key ? watch.since : null
  const stuck = stuckAllowed && isPushStuck(view, observedAt, watchingSince)
  return { key, stuck, inFlight: view?.push.status === 'PENDING' && !stuck }
}

export interface ScreenStatus {
  state: DraftState
  issues: SyncFilterIssue[]
  /** O status do push da última versão publicada, como o backend o dá (`null` sem dados). */
  pushStatus: SyncConfigPushStatus | null
  /** `PENDING` há tempo demais (ver {@link isPushStuck}). */
  stuck: boolean
  /** O gav-tse recusou a versão publicada (`REJECTED`). */
  pushRejected: boolean
  /** O que fazer com o push da versão publicada (ver {@link pushRecovery}). */
  recovery: PushRecovery
  /** Reenviar a versão publicada é (parte do) conserto documentado. */
  pushRetryable: boolean
  /**
   * O push da versão publicada ainda a caminho: bloqueia processar outra
   * versão. É o `inFlight` do polling.
   */
  blocksProcessing: boolean
  /** Identidade do push pendente (ver `pendingPushKey`); `null` sem pendência. */
  pendingKey: string | null
  /** O gav-tse informa uma versão mais nova que a publicada (ver `isAppliedAhead`). */
  appliedAhead: boolean
  /**
   * O contador de versões do Elo está atrás do gav-tse (o diagnóstico do
   * backend, ou a leitura ao vivo adiante — também antes da primeira
   * publicação): QUALQUER versão que sair daqui — reenvio ou rascunho novo — é
   * recusada como obsoleta até reposicioná-lo.
   */
  counterBehind: boolean
  /**
   * O `counterBehind` da primeira publicação vem de um documento aceito lá
   * (`source: database`) cuja versão o `GET` devolve ILEGÍVEL: o contador está
   * atrás, mas o conserto do runbook ("reposicione acima da versão que o `GET`
   * mostra") não tem número — e versão ilegível, no runbook, é o contrato do
   * `GET` (o gav-tse), não o contador. Primeiro o `GET` volta ao contrato; aí a
   * versão lida dá o número. Muda o que se DIZ, não o que se bloqueia.
   */
  counterBehindUnreadable: boolean
  /** O gav-tse diz que o que vigora lá não é a publicada (ver `isRemoteDivergent`). */
  remoteDivergent: boolean
  /**
   * `UNCONFIRMED` só porque a conferência não leu, e a leitura ao vivo mostra
   * a publicada em vigor (ver `isVerifiedLive`): nada a recuperar.
   */
  verifiedLive: boolean
  /** O servidor tem um rascunho salvo (o `POST` exige um, e a revisão dele). */
  hasDraft: boolean
  canProcess: boolean
  canRetryPush: boolean
}

/**
 * Tudo o que a tela deriva das respostas, num lugar só — para o render e
 * para a conferência com os dados recém-lidos antes de processar, que não
 * podem discordar entre si. `remote` é a leitura ao vivo do gav-tse
 * (`GET /sync-config/status`) PAREADA com `view` ({@link liveReadFor});
 * ausente, nada é afirmado sobre ela.
 */
export function deriveScreenStatus(
  view: SyncConfigView | undefined,
  remote: SyncConfigRemote | null | undefined,
  working: SyncFilterDocument,
  observedAt: number,
  watch: PendingWatch | null,
  stuckAllowed = true,
): ScreenStatus {
  const state = deriveDraftState(view, working, remote)
  const issues = validateDocument(working)
  const { key, stuck, inFlight } = pushInFlightOf(view, observedAt, watch, stuckAllowed)
  const pushStatus = view?.push.status ?? null
  const appliedAhead = isAppliedAhead(view, remote)
  const verifiedLive = isVerifiedLive(view, remote)
  const recovery = recoveryWithLiveRead(
    pushRecovery(view?.push, stuck),
    appliedAhead,
    verifiedLive,
    inFlight,
  )
  const pushRetryable = RESENDABLE.has(recovery)
  const hasDraft = !!view?.draft
  // Nada publicado por esta tela, mas o gav-tse já tem um documento de versão
  // ≥ 1 (o secret vem como 0): a primeira publicação (v1) seria recusada como
  // obsoleta — o `VERSÃO DE FORA` antes mesmo do primeiro push. Também com a
  // versão ILEGÍVEL, se a fonte é `database`: um documento aceito por `PUT`,
  // e o gav-tse só aceita versão mais nova que a que tem (o secret é a 0) —
  // logo ≥ 1, e a v1 daqui é recusada do mesmo jeito (o mesmo `counterBehind`,
  // que bloqueia o mesmo; o conserto dito é outro: `counterBehindUnreadable`). Pareada
  // (`liveReadFor`), a leitura é de um status que também não tinha nada
  // publicado; `matchesPublished` nulo é a mesma garantia, como defesa.
  const firstPublication = !!view && !view.published && remote?.matchesPublished == null
  const counterBehindUnreadable =
    firstPublication && remote?.version === null && remote.source === 'database'
  const firstPublicationBehind =
    (firstPublication && (remote?.version ?? 0) > 0) || counterBehindUnreadable
  return {
    state,
    issues,
    pushStatus,
    stuck,
    pushRejected: pushStatus === 'REJECTED',
    recovery,
    pushRetryable,
    // Bloqueia processar OUTRA versão enquanto um push está a caminho —
    // inclusive o da primeira publicação. Travado já não bloqueia.
    blocksProcessing: inFlight,
    pendingKey: key,
    appliedAhead,
    counterBehind: appliedAhead || firstPublicationBehind || recovery === 'resendAfterCounter',
    counterBehindUnreadable,
    remoteDivergent: isRemoteDivergent(view, remote),
    verifiedLive,
    hasDraft,
    ...processability({
      state,
      valid: issues.length === 0,
      retryablePush: pushRetryable,
      blocked: inFlight,
      hasDraft,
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
  if (state === 'inherited') {
    return 'A tela mostra o filtro que vigora hoje no gav-tse. Salvar grava ele como rascunho; nada é aplicado até processar.'
  }
  if (status.issues.length > 0) return 'Corrija os problemas apontados antes de processar.'
  if (state === 'saved' && status.blocksProcessing) {
    return 'O envio da versão anterior ainda está a caminho: aguarde o resultado antes de processar outra.'
  }
  if (state === 'processed' && status.recovery === 'fixDraft') {
    return 'O gav-tse recusou esta versão: corrija (ou estreite) o rascunho, salve e processe uma versão nova.'
  }
  if (state === 'processed' && status.recovery === 'investigate') {
    return 'O gav-tse não confirmou esta versão por um motivo do lado de lá (veja o detalhe no painel de status): processar de novo não resolve.'
  }
  if (state === 'processed' && status.pushRetryable && !status.hasDraft) {
    return 'O servidor não tem rascunho salvo: salve a configuração como rascunho para poder reenviá-la.'
  }
  if (status.canRetryPush) {
    switch (status.recovery) {
      case 'fixOrResend':
        // A recusa do documento continua sendo o conserto — mas, com o gav-tse
        // adiante, qualquer versão que sair daqui (reenvio ou nova) é recusada
        // como obsoleta antes de o contador ser reposicionado.
        return status.counterBehind
          ? 'O gav-tse recusou esta versão, e o contador de versões do Elo está atrás do dele: reposicione o contador (runbook) e só então corrija o rascunho e processe uma versão nova — ou, se o problema foi corrigido no TSE, processe novamente para reenviá-la.'
          : 'O gav-tse recusou esta versão: corrija o rascunho, salve e processe uma versão nova — ou, se o problema foi corrigido no TSE, processe novamente para reenviá-la.'
      case 'resendAfterCounter':
        return 'O contador de versões do Elo está atrás do gav-tse: reposicione-o (runbook) e só então processe novamente para reenviar a versão publicada.'
      default:
        return 'O envio da versão publicada não teve resposta registrada: processe novamente para reenviá-la.'
    }
  }
  if (status.canProcess && status.counterBehindUnreadable) {
    return 'O gav-tse já tem um filtro enviado a ele, mas devolve a versão dele ilegível (o GET saiu do contrato): resolva o GET com o time do gav-tse e, com a versão legível, reposicione o contador acima dela (runbook) antes de processar — senão o gav-tse recusa a primeira versão como obsoleta.'
  }
  if (status.canProcess && status.counterBehind) {
    return 'O contador de versões do Elo está atrás do gav-tse: reposicione-o (runbook) antes de processar, senão o gav-tse recusa a versão nova como obsoleta.'
  }
  if (status.canProcess) return 'O rascunho salvo está pronto para ser processado.'
  return 'Nada a processar: a configuração salva já é a versão publicada.'
}
