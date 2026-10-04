import { describe, expect, it } from 'vitest'
import {
  addId,
  deriveDraftState,
  derivePushStatus,
  documentsEqual,
  EMPTY_SYNC_FILTER,
  findNarrowing,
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

describe('derivePushStatus', () => {
  const base = { version: 3, requestedAt: '2026-10-01T12:00:00Z', acceptedAt: null, error: null }
  const accepted = { ...base, acceptedAt: '2026-10-01T12:00:05Z' }

  it('sem aceite nem erro é pendente', () => {
    expect(derivePushStatus(base, 3)).toBe('pending')
  })

  it('aceito sem erro é sucesso', () => {
    expect(derivePushStatus(accepted, 3)).toBe('success')
  })

  it('erro é erro, inclusive o aceito-mas-não-conferido (UNCONFIRMED:)', () => {
    expect(derivePushStatus({ ...base, error: '400 bad partner' }, 3)).toBe('error')
    expect(derivePushStatus({ ...accepted, error: 'UNCONFIRMED:get-failed' }, 3)).toBe('error')
  })

  it('o sucesso de uma versão ANTERIOR não vale pela publicada: é pendente', () => {
    expect(derivePushStatus(accepted, 4)).toBe('pending')
    expect(derivePushStatus(null, 4)).toBe('pending')
  })

  it('sem publicação nem push não há status', () => {
    expect(derivePushStatus(null, null)).toBeNull()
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

  it('remover um parceiro leva junto a restrição de tipos dele', () => {
    const d = doc({ partners: ['1', '1026'], giftTypes: { '1026': ['12'], '1': ['3'] } })
    expect(removeId(d, 'partners', '1026')).toEqual(
      doc({ partners: ['1'], giftTypes: { '1': ['3'] } }),
    )
  })
})
