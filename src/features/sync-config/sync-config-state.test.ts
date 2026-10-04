import { optionLabel } from './sync-config-labels'
import { describe, expect, it } from 'vitest'
import {
  addId,
  deriveDraftState,
  derivePushStatus,
  documentsEqual,
  EMPTY_SYNC_FILTER,
  findNarrowing,
  findWidening,
  parseDocument,
  canonicalId,
  isAppliedAhead,
  isAppliedBehind,
  isAwaitingPush,
  isPushForPublished,
  isPushStuck,
  isPushUnconfirmed,
  deriveScreenStatus,
  pendingPushKey,
  processability,
  PUSH_STUCK_AFTER_MS,
  PUSH_STUCK_BY_SERVER_AGE_MS,
  removeId,
  validateDocument,
} from './sync-config-state'
import type { SyncConfigView, SyncFilterDocument } from './types/sync-config.types'

function doc(partial: Partial<SyncFilterDocument> = {}): SyncFilterDocument {
  return { ...EMPTY_SYNC_FILTER, ...partial }
}

function view(partial: Partial<SyncConfigView> = {}): SyncConfigView {
  return { draft: null, published: null, lastPush: null, appliedVersion: null, ...partial }
}

const PUBLISHED = doc({ tenants: ['7', '9'] })

function publishedView(draft: SyncFilterDocument | null): SyncConfigView {
  return view({
    published: {
      version: 3,
      document: PUBLISHED,
      publishedAt: '2026-10-01T12:00:00Z',
      publishedBy: null,
    },
    draft: draft && { document: draft, updatedAt: '2026-10-02T12:00:00Z', updatedBy: null },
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

describe('deriveDraftState', () => {
  it('tela diferente do rascunho salvo é "não salvo"', () => {
    expect(deriveDraftState(publishedView(null), doc({ tenants: ['7'] }))).toBe('unsaved')
  })

  it('rascunho salvo diferente do publicado é "salvo, não processado"', () => {
    const draft = doc({ tenants: ['7'] })
    expect(deriveDraftState(publishedView(draft), draft)).toBe('saved')
  })

  it('rascunho igual ao publicado é "processado"', () => {
    expect(deriveDraftState(publishedView(PUBLISHED), PUBLISHED)).toBe('processed')
    // Sem rascunho, a tela mostra o publicado: também processado.
    expect(deriveDraftState(publishedView(null), PUBLISHED)).toBe('processed')
  })

  it('rascunho salvo sem versão publicada nenhuma é "salvo"; nada no servidor é "vazio"', () => {
    const draft = doc({ tenants: ['7'] })
    const v = view({
      draft: { document: draft, updatedAt: '2026-10-02T12:00:00Z', updatedBy: null },
    })
    expect(deriveDraftState(v, draft)).toBe('saved')
    expect(deriveDraftState(view(), EMPTY_SYNC_FILTER)).toBe('empty')
  })
})

describe('derivePushStatus / isPushStuck', () => {
  const base = { version: 3, requestedAt: '2026-10-01T12:00:00Z', acceptedAt: null, error: null }
  const accepted = { ...base, acceptedAt: '2026-10-01T12:00:05Z' }
  const published = (version: number) => ({
    version,
    document: PUBLISHED,
    publishedAt: '2026-10-01T12:00:00Z',
    publishedBy: null,
  })
  const at = (push: SyncConfigView['lastPush'], version: number | null) =>
    view({ lastPush: push, published: version === null ? null : published(version) })

  it('sem aceite nem erro é pendente', () => {
    expect(derivePushStatus(at(base, 3))).toBe('pending')
  })

  it('aceito sem erro é sucesso', () => {
    expect(derivePushStatus(at(accepted, 3))).toBe('success')
  })

  it('erro é erro, inclusive o aceito-mas-não-conferido (UNCONFIRMED:)', () => {
    expect(derivePushStatus(at({ ...base, error: '400 bad partner' }, 3))).toBe('error')
    expect(derivePushStatus(at({ ...accepted, error: 'UNCONFIRMED:get-failed' }, 3))).toBe('error')
  })

  it('o sucesso de uma versão ANTERIOR não vale pela publicada: é pendente', () => {
    expect(derivePushStatus(at(accepted, 4))).toBe('pending')
    expect(isAwaitingPush(at(accepted, 4))).toBe(true)
    expect(derivePushStatus(at(null, 4))).toBe('pending')
  })

  it('a versão que o gav-tse confirma aplicada vale mesmo sem push registrado para ela', () => {
    const v = view({ lastPush: null, published: published(3), appliedVersion: 3 })
    expect(isAwaitingPush(v)).toBe(false)
    expect(derivePushStatus(v)).toBe('success')
    expect(isPushStuck(v, derivePushStatus(v), Date.now(), null)).toBe(false)
    // A conferência ao vivo vence a linha de push: um UNCONFIRMED resolvido depois.
    const unconfirmed = view({
      lastPush: { ...accepted, error: 'UNCONFIRMED:get-failed' },
      published: published(3),
      appliedVersion: 3,
    })
    expect(derivePushStatus(unconfirmed)).toBe('success')
    // Push antigo com erro não aparece como o da versão confirmada.
    const old = view({
      lastPush: { ...base, error: '400' },
      published: published(4),
      appliedVersion: 4,
    })
    expect(derivePushStatus(old)).toBe('success')
    expect(isPushForPublished(old)).toBe(false)
  })

  it('versão aplicada MAIS NOVA que a publicada não é sucesso: é desalinhamento', () => {
    const ahead = view({ lastPush: null, published: published(3), appliedVersion: 10 })
    expect(isAppliedAhead(ahead)).toBe(true)
    expect(derivePushStatus(ahead)).not.toBe('success')
  })

  it('sem publicação nem push não há status', () => {
    expect(derivePushStatus(at(null, null))).toBeNull()
  })

  it('travado pelo tempo OBSERVADO nesta tela, medido só no relógio do navegador', () => {
    // Carimbos do servidor ignorados aqui: o navegador pode estar adiantado.
    const watching = 1_000_000
    const recent = at({ ...base, requestedAt: new Date(watching).toISOString() }, 3)
    expect(
      isPushStuck(recent, derivePushStatus(recent), watching + PUSH_STUCK_AFTER_MS - 1, watching),
    ).toBe(false)
    expect(
      isPushStuck(recent, derivePushStatus(recent), watching + PUSH_STUCK_AFTER_MS + 1, watching),
    ).toBe(true)
  })

  it('um relógio adiantado em minutos não trava um push recém-pedido', () => {
    const requested = Date.parse(base.requestedAt)
    const skewed = requested + 15 * 60_000
    expect(isPushStuck(at(base, 3), derivePushStatus(at(base, 3)), skewed, skewed)).toBe(false)
  })

  it('sem observação, só trava pela idade do servidor acima do corte folgado', () => {
    const requested = Date.parse(base.requestedAt)
    expect(
      isPushStuck(
        at(base, 3),
        derivePushStatus(at(base, 3)),
        requested + PUSH_STUCK_BY_SERVER_AGE_MS - 1,
        null,
      ),
    ).toBe(false)
    expect(
      isPushStuck(
        at(base, 3),
        derivePushStatus(at(base, 3)),
        requested + PUSH_STUCK_BY_SERVER_AGE_MS + 1,
        null,
      ),
    ).toBe(true)
    // Aguardando o push da v4 com o da v3 registrado: conta de quando a v4 foi publicada.
    expect(
      isPushStuck(
        at(accepted, 4),
        derivePushStatus(at(accepted, 4)),
        requested + PUSH_STUCK_BY_SERVER_AGE_MS + 1,
        null,
      ),
    ).toBe(true)
    // Sem NENHUM registro de push (ex.: logo após a primeira publicação), conta
    // de quando a versão foi publicada — também abaixo do corte, não trava.
    expect(
      isPushStuck(
        at(null, 4),
        derivePushStatus(at(null, 4)),
        requested + PUSH_STUCK_BY_SERVER_AGE_MS - 1,
        null,
      ),
    ).toBe(false)
    expect(
      isPushStuck(
        at(null, 4),
        derivePushStatus(at(null, 4)),
        requested + PUSH_STUCK_BY_SERVER_AGE_MS + 1,
        null,
      ),
    ).toBe(true)
    expect(
      isPushStuck(
        at(accepted, 3),
        derivePushStatus(at(accepted, 3)),
        requested + PUSH_STUCK_BY_SERVER_AGE_MS * 10,
        0,
      ),
    ).toBe(false)
  })

  it('a identidade do pendente é a versão publicada: não muda quando a linha de push aparece', () => {
    // Aguardando o push da v4 e, depois, push da v4 registrado: a mesma contagem.
    const awaiting = at(accepted, 4)
    const key = `v4@${awaiting.published?.publishedAt}`
    expect(pendingPushKey(awaiting, derivePushStatus(awaiting))).toBe(key)
    const pushed = at({ ...base, version: 4 }, 4)
    expect(pendingPushKey(pushed, derivePushStatus(pushed))).toBe(key)
    expect(pendingPushKey(at(accepted, 3), derivePushStatus(at(accepted, 3)))).toBeNull()
  })

  it('a mesma versão publicada em outro instante (contador reiniciado) é outro pendente', () => {
    const first = at(accepted, 4)
    const restarted: SyncConfigView = {
      ...first,
      published: first.published && { ...first.published, publishedAt: '2030-01-01T00:00:00.000Z' },
    }
    expect(pendingPushKey(restarted, derivePushStatus(restarted))).not.toBe(
      pendingPushKey(first, derivePushStatus(first)),
    )
  })
})

describe('processability', () => {
  const input = {
    state: 'processed' as const,
    valid: true,
    retryablePush: false,
    blocked: false,
  }

  it('rascunho salvo e válido pode ser processado', () => {
    expect(processability({ ...input, state: 'saved' }).canProcess).toBe(true)
  })

  it('já processado só reprocessa para repetir um envio travado ou não conferido', () => {
    expect(processability(input)).toEqual({ canProcess: false, canRetryPush: false })
    expect(processability({ ...input, retryablePush: true })).toEqual({
      canProcess: true,
      canRetryPush: true,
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

describe('deriveScreenStatus — recusa x não conferido', () => {
  const published = { version: 3, document: PUBLISHED, publishedAt: 'x', publishedBy: null }
  const push = { version: 3, requestedAt: '2026-10-01T12:00:00Z', acceptedAt: null }

  it('recusa do gav-tse é permanente: não oferece reprocessar o mesmo documento', () => {
    const v = view({ published, lastPush: { ...push, error: '400 bad partner' } })
    const status = deriveScreenStatus(v, PUBLISHED, 0, null)
    expect(status.pushRejected).toBe(true)
    expect(status.canRetryPush).toBe(false)
    expect(isPushUnconfirmed(v, status.pushStatus)).toBe(false)
  })

  it('aceito mas não conferido pode ser repetido', () => {
    const v = view({
      published,
      lastPush: { ...push, acceptedAt: 'y', error: 'UNCONFIRMED:get-failed' },
    })
    const status = deriveScreenStatus(v, PUBLISHED, 0, null)
    expect(status.pushRejected).toBe(false)
    expect(status.canRetryPush).toBe(true)
  })
})

describe('isAppliedBehind', () => {
  const published = { version: 4, document: PUBLISHED, publishedAt: 'x', publishedBy: null }
  const accepted = { version: 4, requestedAt: 'x', acceptedAt: 'y', error: null }

  it('aceito com o gav-tse numa versão anterior: atrás, e por isso PENDENTE (não sucesso)', () => {
    const behind = view({ published, lastPush: accepted, appliedVersion: 3 })
    expect(isAppliedBehind(behind)).toBe(true)
    expect(derivePushStatus(behind)).toBe('pending')
    expect(pendingPushKey(behind, derivePushStatus(behind))).not.toBeNull()
  })

  it('versão aplicada desconhecida ou em dia não é atraso', () => {
    expect(isAppliedBehind(view({ published, lastPush: accepted, appliedVersion: null }))).toBe(
      false,
    )
    expect(isAppliedBehind(view({ published, lastPush: accepted, appliedVersion: 4 }))).toBe(false)
  })
})

describe('deriveScreenStatus — casos de borda do push', () => {
  const published = (version: number) => ({
    version,
    document: PUBLISHED,
    publishedAt: '2026-10-01T12:00:00Z',
    publishedBy: null,
  })

  it('não oferece reenviar quando o gav-tse informa uma versão mais nova', () => {
    const v = view({
      published: published(5),
      lastPush: {
        version: 5,
        requestedAt: '2026-10-01T12:00:00Z',
        acceptedAt: 'x',
        error: 'UNCONFIRMED:get-failed',
      },
      appliedVersion: 7,
    })
    const status = deriveScreenStatus(v, PUBLISHED, 0, null)
    expect(status.appliedAhead).toBe(true)
    expect(status.canRetryPush).toBe(false)
  })

  it('primeira publicação aguardando o push (sem registro ainda) bloqueia processar outra', () => {
    const draft = doc({ tenants: ['7'] })
    const publishedAt = Date.parse(published(1).publishedAt)
    const v = view({
      published: published(1),
      draft: { document: draft, updatedAt: 'x', updatedBy: null },
      lastPush: null,
      appliedVersion: null,
    })
    const status = deriveScreenStatus(v, draft, publishedAt + 60_000, null)
    expect(status.pushStatus).toBe('pending')
    expect(status.blocksProcessing).toBe(true)
    expect(status.canProcess).toBe(false)
  })

  it('publicação antiga sem nenhum registro de push (expurgado) não bloqueia', () => {
    const draft = doc({ tenants: ['7'] })
    const publishedAt = Date.parse(published(3).publishedAt)
    const v = view({
      published: published(3),
      draft: { document: draft, updatedAt: 'x', updatedBy: null },
      lastPush: null,
      appliedVersion: null,
    })
    const status = deriveScreenStatus(v, draft, publishedAt + PUSH_STUCK_BY_SERVER_AGE_MS + 1, null)
    expect(status.stuck).toBe(true)
    expect(status.blocksProcessing).toBe(false)
    expect(status.canProcess).toBe(true)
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

describe('derivePushStatus — versão aplicada mais nova', () => {
  it('vem antes de "aguardando": desalinhamento, sem polling', () => {
    const v = view({
      published: { version: 5, document: PUBLISHED, publishedAt: 'x', publishedBy: null },
      lastPush: { version: 4, requestedAt: 'x', acceptedAt: 'y', error: null },
      appliedVersion: 7,
    })
    expect(derivePushStatus(v)).toBe('error')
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
