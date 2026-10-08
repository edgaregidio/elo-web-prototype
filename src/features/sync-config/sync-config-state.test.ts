import { optionLabel } from './sync-config-labels'
import { describe, expect, it } from 'vitest'
import {
  addId,
  deriveDraftState,
  baselineDocument,
  documentsEqual,
  EMPTY_SYNC_FILTER,
  findNarrowing,
  findWidening,
  hasBackfillCaveat,
  parseDocument,
  canonicalId,
  isAppliedAhead,
  isPushStuck,
  isRemoteDivergent,
  isUnfiltered,
  liveReadFor,
  deriveScreenStatus,
  pendingPushKey,
  processability,
  pushRecovery,
  processHint,
  PUSH_STUCK_AFTER_MS,
  PUSH_STUCK_BY_SERVER_AGE_MS,
  removeId,
  serverDraftDocument,
  serverMatches,
  toFilterBody,
  validateDocument,
} from './sync-config-state'
import type {
  SyncConfigPush,
  SyncConfigPushStatus,
  SyncConfigRemote,
  SyncConfigView,
  SyncFilterDocument,
} from './types/sync-config.types'

function doc(partial: Partial<SyncFilterDocument> = {}): SyncFilterDocument {
  return { ...EMPTY_SYNC_FILTER, ...partial }
}

function push(status: SyncConfigPushStatus, partial: Partial<SyncConfigPush> = {}): SyncConfigPush {
  return {
    status,
    version: status === 'NEVER_PUBLISHED' ? null : 3,
    requestedAt: null,
    acceptedAt: null,
    error: null,
    backfillJobs: [],
    ...partial,
  }
}

function view(partial: Partial<SyncConfigView> = {}): SyncConfigView {
  return {
    draft: null,
    published: null,
    draftDiffersFromPublished: false,
    push: push('NEVER_PUBLISHED'),
    ...partial,
  }
}

function remote(partial: Partial<SyncConfigRemote> = {}): SyncConfigRemote {
  return {
    reachable: true,
    refreshing: false,
    present: true,
    version: 3,
    appliedAt: '2026-10-01T12:05:00Z',
    receivedAt: '2026-10-01T12:00:02Z',
    source: 'database',
    matchesPublished: true,
    filter: null,
    error: null,
    readAt: '2026-10-01T12:06:00Z',
    ...partial,
  }
}

const PUBLISHED = doc({ tenants: ['7', '9'] })

const published = (version = 3, publishedAt = '2026-10-01T12:00:00Z') => ({
  version,
  filter: PUBLISHED,
  publishedAt,
  publishedBy: null,
  draftRevision: 1,
})

const draftOf = (document: SyncFilterDocument, revision = 2) => ({
  ...document,
  revision,
  updatedAt: '2026-10-02T12:00:00Z',
  updatedBy: null,
})

function publishedView(
  draft: SyncFilterDocument | null,
  pushStatus: SyncConfigPushStatus = 'CONFIRMED',
): SyncConfigView {
  return view({
    published: published(),
    draft: draft && draftOf(draft),
    draftDiffersFromPublished: draft !== null && !documentsEqual(draft, PUBLISHED),
    push: push(pushStatus),
  })
}

describe('parseDocument', () => {
  it('aceita ids numéricos (grafia de saída do gav-tse) e os torna string', () => {
    expect(parseDocument({ tenants: [7], units: [], partners: [], giftTypes: { 1: [3] } })).toEqual(
      doc({ tenants: ['7'], giftTypes: { '1': ['3'] } }),
    )
  })

  it('só aceita ids na grafia canônica do gav-tse', () => {
    expect(canonicalId('153')).toBe('153')
    expect(canonicalId(153)).toBe('153')
    for (const bad of ['0153', ' 153', 'abc', '', 1e21, -1, 1.5, null]) {
      expect(canonicalId(bad)).toBeNull()
    }
    expect(parseDocument({ tenants: ['0153'], units: [], partners: [], giftTypes: {} })).toBeNull()
  })

  it('dimensão ausente ou de outro tipo é rejeitada, NUNCA completada com vazio (= todos)', () => {
    expect(parseDocument({ tenants: ['7'], units: [], partners: [] })).toBeNull()
    expect(parseDocument({ tenants: ['7'], units: [], partners: [], giftTypes: null })).toBeNull()
    expect(parseDocument({ filter: { tenants: ['7'] } })).toBeNull()
    expect(parseDocument(undefined)).toBeNull()
  })
})

describe('documentsEqual', () => {
  it('ignora ordem e repetição dos ids e a ordem das chaves de giftTypes', () => {
    expect(
      documentsEqual(
        doc({ tenants: ['9', '7', '7'], giftTypes: { '2': ['5', '4'], '1': ['3'] } }),
        doc({ tenants: ['7', '9'], giftTypes: { '1': ['3'], '2': ['4', '5'] } }),
      ),
    ).toBe(true)
  })

  it('distingue "sem restrição de tipos" de uma restrição', () => {
    expect(documentsEqual(doc(), doc({ giftTypes: { '1': ['3'] } }))).toBe(false)
  })
})

describe('serverDraftDocument / toFilterBody', () => {
  it('o rascunho achatado vira SÓ as quatro dimensões; sem rascunho, o publicado (`filter`)', () => {
    const draft = doc({ tenants: ['7'] })
    expect(serverDraftDocument(publishedView(draft))).toEqual(draft)
    expect(Object.keys(serverDraftDocument(publishedView(draft)))).toEqual([
      'tenants',
      'units',
      'partners',
      'giftTypes',
    ])
    expect(serverDraftDocument(publishedView(null))).toEqual(PUBLISHED)
    expect(serverDraftDocument(view())).toEqual(EMPTY_SYNC_FILTER)
    expect(toFilterBody(draftOf(draft))).toEqual(draft)
  })
})

describe('serverMatches', () => {
  it('confere o documento e, quando pedida, a revisão do rascunho e a versão publicada', () => {
    const draft = doc({ tenants: ['7'] })
    const v = publishedView(draft)
    expect(serverMatches(v, { draft })).toBe(true)
    expect(serverMatches(v, { draft, draftRevision: 2, publishedVersion: 3 })).toBe(true)
    // Outro salvou o MESMO conteúdo de novo: a revisão é que mostra.
    expect(serverMatches(v, { draft, draftRevision: 1 })).toBe(false)
    expect(serverMatches(v, { draft, publishedVersion: 2 })).toBe(false)
    expect(serverMatches(v, { draft: doc() })).toBe(false)
  })
})

describe('baselineDocument / estado inherited (PP-345)', () => {
  const vigente = doc({ tenants: ['7'] })

  it('prefere rascunho > publicada > filtro em vigor lá > vazio', () => {
    const draft = doc({ tenants: ['9'] })
    expect(baselineDocument(publishedView(draft), remote({ filter: vigente }))).toEqual(draft)
    expect(baselineDocument(publishedView(null), remote({ filter: vigente }))).toEqual(PUBLISHED)
    expect(baselineDocument(view(), remote({ filter: vigente }))).toEqual(vigente)
    expect(baselineDocument(view(), remote({ filter: null }))).toEqual(EMPTY_SYNC_FILTER)
    expect(baselineDocument(view(), null)).toEqual(EMPTY_SYNC_FILTER)
  })

  it('sem histórico, na tela o vigente é "inherited"; editar a partir dele é "unsaved"', () => {
    const live = remote({ filter: vigente, version: 0, source: 'secret' })
    expect(deriveDraftState(view(), vigente, live)).toBe('inherited')
    expect(deriveDraftState(view(), doc({ tenants: ['7', '9'] }), live)).toBe('unsaved')
    // Sem o filtro de lá, continua o "empty" de sempre.
    expect(deriveDraftState(view(), EMPTY_SYNC_FILTER, remote({ filter: null }))).toBe('empty')
  })
})

describe('deriveDraftState', () => {
  it('tela diferente do rascunho salvo é "não salvo"', () => {
    expect(deriveDraftState(publishedView(null), doc({ tenants: ['7'] }))).toBe('unsaved')
  })

  it('"salvo" x "processado" é o que o SERVIDOR diz (draftDiffersFromPublished)', () => {
    const draft = doc({ tenants: ['7'] })
    expect(deriveDraftState(publishedView(draft), draft)).toBe('saved')
    // Mesmo conteúdo, mas o servidor diz que difere: vale o servidor.
    expect(
      deriveDraftState({ ...publishedView(PUBLISHED), draftDiffersFromPublished: true }, PUBLISHED),
    ).toBe('saved')
  })

  it('rascunho igual ao publicado é "processado"', () => {
    expect(deriveDraftState(publishedView(PUBLISHED), PUBLISHED)).toBe('processed')
    // Sem rascunho, a tela mostra o publicado: também processado.
    expect(deriveDraftState(publishedView(null), PUBLISHED)).toBe('processed')
  })

  it('rascunho salvo sem versão publicada nenhuma é "salvo"; nada no servidor é "vazio"', () => {
    const draft = doc({ tenants: ['7'] })
    const v = view({ draft: draftOf(draft), draftDiffersFromPublished: true })
    expect(deriveDraftState(v, draft)).toBe('saved')
    expect(deriveDraftState(view(), EMPTY_SYNC_FILTER)).toBe('empty')
  })
})

describe('isUnfiltered', () => {
  it('só as quatro dimensões vazias são "todo o TSE"', () => {
    expect(isUnfiltered(doc())).toBe(true)
    expect(isUnfiltered(doc({ units: ['153'] }))).toBe(false)
    expect(isUnfiltered(doc({ giftTypes: { '1026': ['12'] } }))).toBe(false)
  })
})

describe('isPushStuck / pendingPushKey', () => {
  const pending = (publishedAt = '2026-10-01T12:00:00Z', version = 3) =>
    view({
      published: published(version, publishedAt),
      push: push('PENDING', { version }),
    })

  it('só PENDING trava; os demais status vêm do backend como são', () => {
    for (const status of ['CONFIRMED', 'UNCONFIRMED', 'REJECTED', 'STALE'] as const) {
      const v = view({ published: published(), push: push(status) })
      expect(isPushStuck(v, Date.now() + PUSH_STUCK_BY_SERVER_AGE_MS * 10, 0)).toBe(false)
      expect(pendingPushKey(v)).toBeNull()
    }
  })

  it('travado pelo tempo OBSERVADO nesta tela, medido só no relógio do navegador', () => {
    // Carimbos do servidor ignorados aqui: o navegador pode estar adiantado.
    const watching = 1_000_000
    const recent = pending(new Date(watching).toISOString())
    expect(isPushStuck(recent, watching + PUSH_STUCK_AFTER_MS - 1, watching)).toBe(false)
    expect(isPushStuck(recent, watching + PUSH_STUCK_AFTER_MS + 1, watching)).toBe(true)
  })

  it('um relógio adiantado em minutos não trava um push recém-publicado', () => {
    const publishedAt = Date.parse('2026-10-01T12:00:00Z')
    const skewed = publishedAt + 15 * 60_000
    expect(isPushStuck(pending(), skewed, skewed)).toBe(false)
  })

  it('sem observação, só trava pela idade da PUBLICAÇÃO acima do corte folgado', () => {
    const publishedAt = Date.parse('2026-10-01T12:00:00Z')
    expect(isPushStuck(pending(), publishedAt + PUSH_STUCK_BY_SERVER_AGE_MS - 1, null)).toBe(false)
    expect(isPushStuck(pending(), publishedAt + PUSH_STUCK_BY_SERVER_AGE_MS + 1, null)).toBe(true)
  })

  it('a identidade do pendente é a versão publicada e o instante da publicação', () => {
    expect(pendingPushKey(pending())).toBe('v3@2026-10-01T12:00:00Z')
    // A mesma versão publicada em outro instante (contador reiniciado) é outro pendente.
    expect(pendingPushKey(pending('2030-01-01T00:00:00.000Z'))).not.toBe(pendingPushKey(pending()))
  })
})

describe('processability', () => {
  const input = {
    state: 'processed' as const,
    valid: true,
    retryablePush: false,
    blocked: false,
    hasDraft: true,
  }

  it('rascunho salvo e válido pode ser processado', () => {
    expect(processability({ ...input, state: 'saved' }).canProcess).toBe(true)
  })

  it('já processado só reprocessa para reenviar um push travado, não confirmado ou obsoleto', () => {
    expect(processability(input)).toEqual({ canProcess: false, canRetryPush: false })
    expect(processability({ ...input, retryablePush: true })).toEqual({
      canProcess: true,
      canRetryPush: true,
    })
  })

  it('sem rascunho no servidor não há revisão a mandar: nem processa nem reenvia', () => {
    expect(processability({ ...input, retryablePush: true, hasDraft: false })).toEqual({
      canProcess: false,
      canRetryPush: false,
    })
  })

  it('rascunho salvo não processa com o push da versão anterior ainda a caminho', () => {
    expect(processability({ ...input, state: 'saved', blocked: true }).canProcess).toBe(false)
  })

  it('rascunho com problema apontado, ou não salvo, não processa', () => {
    expect(processability({ ...input, state: 'saved', valid: false }).canProcess).toBe(false)
    expect(processability({ ...input, state: 'unsaved' }).canProcess).toBe(false)
  })
})

describe('deriveScreenStatus — os status reais do push', () => {
  const at = (status: SyncConfigPushStatus, error: string | null = null) => ({
    ...publishedView(PUBLISHED, status),
    push: push(status, { error }),
  })

  it('REJECTED 413 (ou sem status legível) não oferece reenviar o mesmo documento', () => {
    for (const error of ['413: request entity too large', null]) {
      const status = deriveScreenStatus(at('REJECTED', error), null, PUBLISHED, 0, null)
      expect(status.pushRejected).toBe(true)
      expect(status.recovery).toBe('fixDraft')
      expect(status.canRetryPush).toBe(false)
      expect(processHint(status)).toMatch(/corrija \(ou estreite\) o rascunho/)
    }
  })

  it('REJECTED 400 oferece reenviar: o conserto pode ter sido do lado do TSE', () => {
    const status = deriveScreenStatus(at('REJECTED', '400: incoerente'), null, PUBLISHED, 0, null)
    expect(status.recovery).toBe('fixOrResend')
    expect(status.canRetryPush).toBe(true)
    expect(processHint(status)).toMatch(/se o problema foi corrigido no TSE/)
  })

  it('contador do Elo atrás (VERSÃO DE FORA / COLISÃO) oferece reenviar, dizendo a pré-condição', () => {
    for (const [s, error] of [
      ['UNCONFIRMED', 'superseded_by_unknown: VERSÃO DE FORA — versão 12 em vigor lá'],
      ['STALE', '409 SYNC_FILTER_STALE: obsoleto (VERSÃO DE FORA: lá vigora a versão 12)'],
      ['STALE', '409 SYNC_FILTER_STALE: obsoleto (COLISÃO DE VERSÃO: lá vigora a versão 3)'],
    ] as const) {
      const status = deriveScreenStatus(at(s, error), null, PUBLISHED, 0, null)
      expect(status.recovery).toBe('resendAfterCounter')
      expect(status.canRetryPush).toBe(true)
      expect(processHint(status)).toMatch(/reposicione-o \(runbook\) e só então/)
    }
  })

  it('casos em que o backend manda NÃO reprocessar não oferecem o reenvio', () => {
    for (const [s, error] of [
      ['UNCONFIRMED', 'filter_absent: GET respondeu 404 depois do 202'],
      ['UNCONFIRMED', 'verify_failed: timeout'],
      ['UNCONFIRMED', 'document_mismatch: versão relida menor'],
      [
        'UNCONFIRMED',
        'superseded_by_unknown: VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA — lá vigora a 2',
      ],
      ['UNCONFIRMED', null],
      ['STALE', '409 X: obsoleto (GET respondeu 404 depois do 409 — inconsistente)'],
      ['STALE', '409 X: obsoleto (VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA: lá vigora a 2)'],
      ['STALE', '409 X: obsoleto (versão em vigor lá: 2 — MENOR que a nossa)'],
      ['STALE', null],
    ] as const) {
      const status = deriveScreenStatus(at(s, error), null, PUBLISHED, 0, null)
      expect(status.recovery).toBe('investigate')
      expect(status.canRetryPush).toBe(false)
      expect(status.canProcess).toBe(false)
      expect(processHint(status)).toMatch(/processar de novo não resolve/)
    }
  })

  it('pushRecovery com o `error` na grafia EXATA do voucher-api (sync-filter-push.service.ts)', () => {
    // Montados como o backend os monta: `409 ${code}: ${message} (${detail})`
    // no STALE, `${motivo}: …` (e a nota dos jobs depois de ` · `) no
    // UNCONFIRMED, `${status}: ${detalhe}` no REJECTED.
    const stale = (detail: string) =>
      `409 STALE_SYNC_FILTER_VERSION: sync filter version 4 is not newer than 12 (${detail})`
    const cases: [SyncConfigPushStatus, string, ReturnType<typeof pushRecovery>][] = [
      ['REJECTED', '400: SYNC_FILTER_INVALID: partner 1026 has a gift type list', 'fixOrResend'],
      ['REJECTED', '413: PAYLOAD_TOO_LARGE: request entity too large', 'fixDraft'],
      [
        'UNCONFIRMED',
        'superseded_by_unknown: VERSÃO DE FORA — versão 12 em vigor lá, maior que qualquer versão publicada pelo Elo (a última é 4) · backfillJobs DESCONHECIDOS: o corpo do 202 veio ilegível',
        'resendAfterCounter',
      ],
      [
        'UNCONFIRMED',
        'superseded_by_unknown: VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA — lá vigora a versão 5, que o Elo não publicou com este conteúdo, e a última do Elo é 7 — o contador NÃO está atrás; não mexa nele.',
        'investigate',
      ],
      [
        'UNCONFIRMED',
        'document_mismatch: versão relida 4 — o GET devolveu a MESMA versão (4) com um documento DIFERENTE do enviado',
        'investigate',
      ],
      [
        'STALE',
        stale(
          'VERSÃO DE FORA: lá vigora a versão 12, maior que qualquer versão publicada pelo Elo (a última é 4) — o filtro em vigor NÃO é o do Elo',
        ),
        'resendAfterCounter',
      ],
      [
        'STALE',
        stale(
          'COLISÃO DE VERSÃO: lá vigora a versão 4 com OUTRO conteúdo — o contador do Elo está fora de sincronia e este filtro NÃO está em vigor no gav-tse',
        ),
        'resendAfterCounter',
      ],
      [
        'STALE',
        // O diagnóstico do `stray` traz parênteses próprios e cita o `resync`.
        stale(
          'VERSÃO DESCONHECIDA ABAIXO DA ÚLTIMA: lá vigora a versão 5, que o Elo não publicou com este conteúdo, e a última do Elo é 7 — o contador NÃO está atrás; não mexa nele. Confira o push.status da versão 7 em GET /sync-config: REJECTED nunca chegou lá — corrija e processe de novo, com "resync": true se o conserto não muda o rascunho (num 413, estreite o filtro)',
        ),
        'investigate',
      ],
      ['STALE', stale('versão em vigor lá: 9, publicada pelo Elo'), 'investigate'],
      [
        'STALE',
        stale(
          'versão em vigor lá: ilegível — o GET devolveu um `version` fora do contrato (inteiro canônico)',
        ),
        'investigate',
      ],
    ]
    for (const [status, error, expected] of cases) {
      expect(pushRecovery(push(status, { error }), false), error).toBe(expected)
    }
  })

  it('pushRecovery: travado reenvia; a caminho, confirmado e nada publicado não têm o que recuperar', () => {
    expect(pushRecovery(push('PENDING'), true)).toBe('resend')
    expect(pushRecovery(push('PENDING'), false)).toBeNull()
    expect(
      pushRecovery(push('CONFIRMED', { error: 'aceite reconhecido num 409' }), false),
    ).toBeNull()
    expect(pushRecovery(push('NEVER_PUBLISHED'), false)).toBeNull()
    expect(pushRecovery(undefined, false)).toBeNull()
  })

  it('CONFIRMED não tem o que reenviar', () => {
    const status = deriveScreenStatus(at('CONFIRMED'), remote(), PUBLISHED, 0, null)
    expect(status.canProcess).toBe(false)
    expect(status.canRetryPush).toBe(false)
  })

  it('PENDING recente bloqueia processar outra versão; travado libera o reenvio', () => {
    const draft = doc({ tenants: ['7'] })
    const publishedAt = Date.parse('2026-10-01T12:00:00Z')
    const v = { ...publishedView(draft, 'PENDING') }
    const fresh = deriveScreenStatus(v, null, draft, publishedAt + 60_000, null)
    expect(fresh.blocksProcessing).toBe(true)
    expect(fresh.canProcess).toBe(false)
    expect(processHint(fresh)).toMatch(/ainda está a caminho/)

    const old = deriveScreenStatus(
      v,
      null,
      draft,
      publishedAt + PUSH_STUCK_BY_SERVER_AGE_MS + 1,
      null,
    )
    expect(old.stuck).toBe(true)
    expect(old.blocksProcessing).toBe(false)
    expect(old.canProcess).toBe(true)

    const stuckProcessed = deriveScreenStatus(
      publishedView(PUBLISHED, 'PENDING'),
      null,
      PUBLISHED,
      publishedAt + PUSH_STUCK_BY_SERVER_AGE_MS + 1,
      null,
    )
    expect(stuckProcessed.canRetryPush).toBe(true)
  })

  it('"travado" só com dados lidos nesta montagem (stuckAllowed)', () => {
    const publishedAt = Date.parse('2026-10-01T12:00:00Z')
    const status = deriveScreenStatus(
      publishedView(PUBLISHED, 'PENDING'),
      null,
      PUBLISHED,
      publishedAt + PUSH_STUCK_BY_SERVER_AGE_MS + 1,
      null,
      false,
    )
    expect(status.stuck).toBe(false)
    expect(status.blocksProcessing).toBe(true)
  })

  it('reenviável mas sem rascunho no servidor: a dica manda salvar antes', () => {
    const v = view({
      published: published(),
      push: push('UNCONFIRMED', { error: 'superseded_by_unknown: VERSÃO DE FORA — v12' }),
    })
    const status = deriveScreenStatus(v, null, PUBLISHED, 0, null)
    expect(status.canRetryPush).toBe(false)
    expect(processHint(status)).toMatch(/salve a configuração como rascunho/)
  })
})

describe('liveReadFor: a leitura ao vivo só contra a MESMA publicação', () => {
  const v3 = publishedView(PUBLISHED, 'CONFIRMED')

  it('usa a leitura quando o status foi julgado contra a versão que a tela mostra', () => {
    const live = remote({ version: 10, matchesPublished: false })
    expect(liveReadFor(v3, { push: push('CONFIRMED'), remote: live })).toBe(live)
    // Nada publicado nos dois lados também pareia (a primeira publicação).
    const first = remote({ version: 5, matchesPublished: null })
    expect(liveReadFor(view(), { push: push('NEVER_PUBLISHED'), remote: first })).toBe(first)
  })

  it('status de OUTRA publicação (mais nova ou mais velha que a da tela) não é usado', () => {
    // Outra aba publicou a v5; o push dela está a caminho e lá vigora a v4 —
    // contra a v3 da tela, "v4 > v3" seria um falso contador atrás.
    const newer = {
      push: push('PENDING', { version: 5 }),
      remote: remote({ version: 4, matchesPublished: false }),
    }
    expect(liveReadFor(v3, newer)).toBeNull()
    const status = deriveScreenStatus(v3, liveReadFor(v3, newer), PUBLISHED, 0, null)
    expect(status.appliedAhead).toBe(false)
    expect(status.counterBehind).toBe(false)
    expect(status.remoteDivergent).toBe(false)
    // Status de antes da publicação da tela (esta aba acabou de processar).
    const older = {
      push: push('STALE', { version: 2 }),
      remote: remote({ version: 2, matchesPublished: false }),
    }
    expect(liveReadFor(v3, older)).toBeNull()
    // A tela sem nada publicado e o status já com uma versão: a tela atrás.
    expect(liveReadFor(view(), { push: push('PENDING'), remote: remote() })).toBeNull()
  })

  it('sem tela ou sem status, nada', () => {
    expect(liveReadFor(undefined, { push: push('CONFIRMED'), remote: remote() })).toBeNull()
    expect(liveReadFor(v3, undefined)).toBeNull()
  })
})

describe('leitura ao vivo do gav-tse (remote)', () => {
  const v = publishedView(PUBLISHED, 'CONFIRMED')

  it('versão em vigor MAIS NOVA que a publicada é desalinhamento', () => {
    expect(isAppliedAhead(v, remote({ version: 10, matchesPublished: false }))).toBe(true)
    expect(isAppliedAhead(v, remote())).toBe(false)
    // Desconhecida (sem leitura, ou gav-tse fora) não afirma nada.
    expect(isAppliedAhead(v, null)).toBe(false)
    expect(isAppliedAhead(v, remote({ version: null, reachable: false }))).toBe(false)
    // `matchesPublished: true` numa versão maior: o backend já publicou essa
    // versão (a tela está atrás) — nunca o contador.
    expect(isAppliedAhead(v, remote({ version: 10, matchesPublished: true }))).toBe(false)
  })

  it('divergente só quando o gav-tse DIZ que vigora outra coisa', () => {
    expect(isRemoteDivergent(v, remote({ matchesPublished: false, version: 2 }))).toBe(true)
    expect(isRemoteDivergent(v, remote({ matchesPublished: null }))).toBe(false)
    expect(isRemoteDivergent(v, null)).toBe(false)
    expect(isRemoteDivergent(view(), remote({ matchesPublished: false }))).toBe(false)
  })

  it('o gav-tse adiante não bloqueia o reenvio: o conserto documentado é reposicionar e reenviar', () => {
    const stale = {
      ...publishedView(PUBLISHED, 'STALE'),
      push: push('STALE', { error: '409 X: obsoleto (VERSÃO DE FORA: lá vigora a versão 10)' }),
    }
    const status = deriveScreenStatus(
      stale,
      remote({ version: 10, matchesPublished: false }),
      PUBLISHED,
      0,
      null,
    )
    expect(status.appliedAhead).toBe(true)
    expect(status.canRetryPush).toBe(true)
  })

  it('o gav-tse adiante é o contador atrás, qualquer que seja o status registrado', () => {
    const ahead = remote({ version: 10, matchesPublished: false })
    const withPush = (p: SyncConfigPush) => ({ ...publishedView(PUBLISHED, p.status), push: p })
    for (const p of [
      // Confirmado e depois superado por uma escrita de fora.
      push('CONFIRMED'),
      // A conferência não leu; a leitura ao vivo agora diz.
      push('UNCONFIRMED', { error: 'verify_failed: timeout' }),
    ]) {
      const status = deriveScreenStatus(withPush(p), ahead, PUBLISHED, 0, null)
      expect(status.recovery).toBe('resendAfterCounter')
      expect(status.counterBehind).toBe(true)
      expect(status.canRetryPush).toBe(true)
      expect(processHint(status)).toMatch(/reposicione-o \(runbook\) e só então/)
    }

    // Travado: reenviar sem reposicionar o contador seria recusado de novo.
    const pending = withPush(push('PENDING'))
    const stuck = deriveScreenStatus(pending, ahead, PUBLISHED, PUSH_STUCK_AFTER_MS + 2, {
      key: pendingPushKey(pending)!,
      since: 1,
    })
    expect(stuck.stuck).toBe(true)
    expect(stuck.recovery).toBe('resendAfterCounter')

    // A caminho: o desfecho vem aí, nada a recuperar ainda.
    const inFlight = deriveScreenStatus(withPush(push('PENDING')), ahead, PUBLISHED, 0, null)
    expect(inFlight.recovery).toBeNull()
    expect(inFlight.canProcess).toBe(false)

    // Recusa do documento: o documento continua sendo o problema.
    const tooLarge = push('REJECTED', { error: '413: request entity too large' })
    const rejected = deriveScreenStatus(withPush(tooLarge), ahead, PUBLISHED, 0, null)
    expect(rejected.recovery).toBe('fixDraft')
    expect(rejected.canRetryPush).toBe(false)
  })

  it('verify_failed com a leitura ao vivo mostrando a publicada em vigor: nada a recuperar', () => {
    const verifyFailed = {
      ...publishedView(PUBLISHED, 'UNCONFIRMED'),
      push: push('UNCONFIRMED', { error: 'verify_failed: 429' }),
    }
    const status = deriveScreenStatus(verifyFailed, remote(), PUBLISHED, 0, null)
    expect(status.verifiedLive).toBe(true)
    expect(status.recovery).toBeNull()
    expect(status.canProcess).toBe(false)
    expect(processHint(status)).toMatch(/Nada a processar/)

    // Sem a leitura, ou com ela de OUTRA versão (as duas consultas correm
    // separadas), a conferência continua por fazer.
    for (const live of [null, remote({ matchesPublished: null }), remote({ version: 2 })]) {
      const unknown = deriveScreenStatus(verifyFailed, live, PUBLISHED, 0, null)
      expect(unknown.verifiedLive).toBe(false)
      expect(unknown.recovery).toBe('investigate')
    }

    // Um motivo que LEU algo errado não é desfeito por uma leitura que agora confere.
    const mismatch = {
      ...verifyFailed,
      push: push('UNCONFIRMED', { error: 'document_mismatch: versão relida 2 — MENOR' }),
    }
    const inconsistent = deriveScreenStatus(mismatch, remote(), PUBLISHED, 0, null)
    expect(inconsistent.verifiedLive).toBe(false)
    expect(inconsistent.recovery).toBe('investigate')
  })

  it('recusa 400 com o gav-tse adiante: a dica do reenvio diz o contador', () => {
    const rejected = {
      ...publishedView(PUBLISHED, 'REJECTED'),
      push: push('REJECTED', { error: '400: incoerente' }),
    }
    const status = deriveScreenStatus(
      rejected,
      remote({ version: 10, matchesPublished: false }),
      PUBLISHED,
      0,
      null,
    )
    expect(status.recovery).toBe('fixOrResend')
    expect(status.canRetryPush).toBe(true)
    expect(processHint(status)).toMatch(/contador de versões do Elo está atrás/)
    // Sem o gav-tse adiante, a dica não fala do contador.
    expect(processHint(deriveScreenStatus(rejected, remote(), PUBLISHED, 0, null))).not.toMatch(
      /contador/,
    )
  })

  it('rascunho novo com o contador atrás: processável, mas a dica diz reposicionar antes', () => {
    const next = doc({ tenants: ['7'] })
    const status = deriveScreenStatus(
      publishedView(next, 'CONFIRMED'),
      remote({ version: 10, matchesPublished: false }),
      next,
      0,
      null,
    )
    expect(status.state).toBe('saved')
    expect(status.canProcess).toBe(true)
    expect(status.canRetryPush).toBe(false)
    expect(status.counterBehind).toBe(true)
    expect(processHint(status)).toMatch(/reposicione-o \(runbook\) antes de processar/)
  })

  it('primeira publicação com o gav-tse já num documento v≥1: o contador está atrás antes do primeiro push', () => {
    const next = doc({ tenants: ['7'] })
    const firstDraft = view({ draft: { ...next, revision: 1, updatedAt: null, updatedBy: null } })
    const behind = deriveScreenStatus(
      firstDraft,
      remote({ version: 5, matchesPublished: null }),
      next,
      0,
      null,
    )
    expect(behind.state).toBe('saved')
    expect(behind.canProcess).toBe(true)
    expect(behind.appliedAhead).toBe(false)
    expect(behind.counterBehind).toBe(true)
    expect(behind.counterBehindUnreadable).toBe(false)
    expect(processHint(behind)).toMatch(/reposicione-o \(runbook\) antes de processar/)

    // Um documento aceito lá (`database`) de versão ilegível também: aceito
    // por `PUT`, é sempre v≥1 — a v1 daqui seria recusada do mesmo jeito.
    const unreadable = deriveScreenStatus(
      firstDraft,
      remote({ version: null, source: 'database', matchesPublished: null }),
      next,
      0,
      null,
    )
    expect(unreadable.counterBehind).toBe(true)
    // ...mas sem número para reposicionar o contador, e versão ilegível é o
    // contrato do GET no runbook: o conserto dito começa pelo GET.
    expect(unreadable.counterBehindUnreadable).toBe(true)
    expect(processHint(unreadable)).toMatch(/resolva o GET com o time do gav-tse/)
    expect(processHint(unreadable)).not.toMatch(/reposicione-o \(runbook\)/)

    // O secret (versão 0) ou a versão desconhecida sem fonte não afirmam nada.
    for (const live of [
      remote({ version: 0, source: 'secret', matchesPublished: null }),
      remote({ version: null, source: null, matchesPublished: null }),
      remote({ version: null, source: 'secret', matchesPublished: null }),
      remote({ version: null, source: null, reachable: false, present: null }),
      null,
      // `matchesPublished` não nulo: o backend já tem uma versão publicada que
      // esta tela ainda não leu (outra aba processou) — a tela está atrás.
      remote({ version: 5, matchesPublished: true }),
      remote({ version: 5, matchesPublished: false }),
    ]) {
      const status = deriveScreenStatus(firstDraft, live, next, 0, null)
      expect(status.counterBehind).toBe(false)
      expect(status.counterBehindUnreadable).toBe(false)
    }
  })
})

describe('hasBackfillCaveat', () => {
  it('todo `error` de um CONFIRMED é a ressalva dos jobs (202 ilegível ou aceite reconhecido num 409)', () => {
    expect(hasBackfillCaveat(push('CONFIRMED'))).toBe(false)
    expect(
      hasBackfillCaveat(
        push('CONFIRMED', { error: 'aceite reconhecido num 409 X: o 202 original se perdeu' }),
      ),
    ).toBe(true)
    expect(
      hasBackfillCaveat(
        push('CONFIRMED', { error: 'backfillJobs DESCONHECIDOS: o corpo do 202 veio ilegível' }),
      ),
    ).toBe(true)
  })

  it('num UNCONFIRMED, só com a nota anexada ao motivo', () => {
    expect(hasBackfillCaveat(push('UNCONFIRMED', { error: 'verify_failed: timeout' }))).toBe(false)
    expect(
      hasBackfillCaveat(
        push('UNCONFIRMED', {
          error:
            'verify_failed: timeout · backfillJobs DESCONHECIDOS: o corpo do 202 veio ilegível',
        }),
      ),
    ).toBe(true)
  })

  it('recusas e obsoletos nunca (não houve aceite)', () => {
    expect(hasBackfillCaveat(push('REJECTED', { error: '400: backfillJobs DESCONHECIDOS' }))).toBe(
      false,
    )
    expect(hasBackfillCaveat(push('STALE', { error: '409 X: y' }))).toBe(false)
    expect(hasBackfillCaveat(undefined)).toBe(false)
  })
})

describe('optionLabel', () => {
  it('só diz "nome indisponível" quando o backend disse que não conhece', () => {
    const names = new Map<string, string | null>([
      ['7', 'PORTO'],
      ['404', null],
    ])
    expect(optionLabel('7', names)).toBe('PORTO (7)')
    expect(optionLabel('404', names)).toBe('ID 404 (nome indisponível)')
    // Ainda carregando ou a consulta falhou: só o id, sem afirmar nada.
    expect(optionLabel('9', names)).toBe('ID 9')
  })
})

describe('findWidening', () => {
  it('lista publicada que fica vazia passa a ser TODOS', () => {
    expect(findWidening(PUBLISHED, doc())).toEqual([{ dimension: 'tenants' }])
  })

  it('acrescentar ids ou continuar vazia não é o alargamento perigoso', () => {
    expect(findWidening(PUBLISHED, doc({ tenants: ['7', '9', '11'] }))).toEqual([])
    expect(findWidening(doc(), doc())).toEqual([])
    // Primeira publicação: cada dimensão vazia passa a ser TODOS (o que roda
    // hoje é o filtro de ambiente, desconhecido da tela).
    expect(findWidening(null, doc({ tenants: ['7'] }))).toEqual([
      { dimension: 'units' },
      { dimension: 'partners' },
    ])
  })

  it('retirar a restrição de tipos de um parceiro sincronizado é alargar', () => {
    expect(findWidening(doc({ giftTypes: { '1026': ['12'] } }), doc())).toEqual([
      { dimension: 'giftTypes', partner: '1026' },
    ])
    // O parceiro saiu inteiro: não traz tipo nenhum, não é alargamento.
    expect(
      findWidening(
        doc({ partners: ['1', '1026'], giftTypes: { '1026': ['12'] } }),
        doc({ partners: ['1'] }),
      ),
    ).toEqual([])
  })
})

describe('findNarrowing', () => {
  it('sem versão publicada não há base de comparação', () => {
    expect(findNarrowing(null, doc({ tenants: ['7'] }))).toEqual([])
  })

  it('remover um id que estava publicado é estreitar', () => {
    expect(findNarrowing(PUBLISHED, doc({ tenants: ['9'] }))).toEqual([
      { dimension: 'tenants', kind: 'removed', ids: ['7'], partner: undefined },
    ])
  })

  it('de "todos" para uma lista é estreitar; de uma lista para "todos" é alargar', () => {
    expect(findNarrowing(doc(), doc({ partners: ['1026'] }))).toEqual([
      { dimension: 'partners', kind: 'restricted', ids: ['1026'], partner: undefined },
    ])
    expect(findNarrowing(PUBLISHED, doc())).toEqual([])
  })

  it('acrescentar ids a uma lista não estreita', () => {
    expect(findNarrowing(PUBLISHED, doc({ tenants: ['7', '9', '11'] }))).toEqual([])
  })

  it('restringir ou tirar tipos de brinde de um parceiro sincronizado é estreitar', () => {
    expect(findNarrowing(doc(), doc({ giftTypes: { '1026': ['12'] } }))).toEqual([
      { dimension: 'giftTypes', kind: 'restricted', ids: ['12'], partner: '1026' },
    ])
    expect(
      findNarrowing(
        doc({ giftTypes: { '1026': ['12', '34'] } }),
        doc({ giftTypes: { '1026': ['12'] } }),
      ),
    ).toEqual([{ dimension: 'giftTypes', kind: 'removed', ids: ['34'], partner: '1026' }])
  })

  it('tipos de um parceiro que não sincronizava antes não são estreitamento', () => {
    expect(
      findNarrowing(
        doc({ partners: ['1'] }),
        doc({ partners: ['1', '1026'], giftTypes: { '1026': ['12'] } }),
      ),
    ).toEqual([])
  })
})

describe('validateDocument', () => {
  it('recusa lista vazia de tipos e chave de giftTypes fora de partners', () => {
    expect(validateDocument(doc({ giftTypes: { '1026': [] } }))).toEqual([
      { kind: 'emptyGiftTypes', partner: '1026' },
    ])
    expect(validateDocument(doc({ partners: ['1'], giftTypes: { '1026': ['12'] } }))).toEqual([
      { kind: 'giftTypesPartnerNotListed', partner: '1026' },
    ])
    expect(validateDocument(doc({ giftTypes: { '1026': ['12'] } }))).toEqual([])
  })
})

describe('addId / removeId', () => {
  it('não duplica ids', () => {
    const d = doc({ tenants: ['7'] })
    expect(addId(d, 'tenants', '7')).toBe(d)
    expect(addId(d, 'tenants', '9').tenants).toEqual(['7', '9'])
  })

  it('remover leva a restrição sempre, sem depender da ordem das remoções', () => {
    const d = doc({ partners: ['1', '1026'], giftTypes: { '1': ['3'], '1026': ['12'] } })
    const oneWay = removeId(removeId(d, 'partners', '1'), 'partners', '1026')
    const otherWay = removeId(removeId(d, 'partners', '1026'), 'partners', '1')
    expect(oneWay).toEqual(doc())
    expect(otherWay).toEqual(oneWay)
  })

  it('remover um parceiro leva junto a restrição de tipos dele', () => {
    const d = doc({ partners: ['1', '1026'], giftTypes: { '1026': ['12'], '1': ['3'] } })
    expect(removeId(d, 'partners', '1026')).toEqual(
      doc({ partners: ['1'], giftTypes: { '1': ['3'] } }),
    )
  })
})
