import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTokens } from '../../auth/storage/token-store'
import { clearStoredListStates } from '../../../lib/list-state-storage'
import {
  BATCH_LIMIT,
  BATCH_QUEUE_MAX_AGE_MS,
  getBatchQueueStore,
  resetBatchQueueStores,
  BATCH_QUEUE_SCHEMA_VERSION,
  batchQueueStorageKey,
  createBatchQueueStore,
} from './batch-queue-store'
import type { ReadVoucherDetails } from '../types/validation.types'

const OWNER = { userId: 'u1', establishmentId: 'e1' }
const KEY = batchQueueStorageKey(OWNER.establishmentId)
const scan = (n: number) => ({ method: 'QR' as const, qr_payload: `qr-${n}` })
const voucher = (n: number) => ({ id: `v${n}`, valueSnapshotCents: 1999 }) as ReadVoucherDetails

describe('batch-queue-store', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('adiciona na ordem de leitura, com chave de idempotência própria por item', () => {
    const store = createBatchQueueStore(OWNER)
    expect(store.add({ voucher: voucher(1), scan: scan(1) })).toBe('added')
    expect(store.add({ voucher: voucher(2), scan: scan(2) })).toBe('added')
    const [a, b] = store.getSnapshot()
    expect([a.id, b.id]).toEqual(['v1', 'v2'])
    expect(a.idempotencyKey).toBeTruthy()
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey)
    expect(a.status).toBe('queued')
  })

  it('bloqueia o mesmo voucher.id duas vezes e mantém a chave do primeiro', () => {
    const store = createBatchQueueStore(OWNER)
    store.add({ voucher: voucher(1), scan: scan(1) })
    const key = store.getSnapshot()[0].idempotencyKey
    expect(store.add({ voucher: voucher(1), scan: scan(9) })).toBe('duplicate')
    expect(store.getSnapshot()).toHaveLength(1)
    expect(store.getSnapshot()[0].idempotencyKey).toBe(key)
  })

  it('recusa o 101º item', () => {
    const store = createBatchQueueStore(OWNER)
    for (let i = 0; i < BATCH_LIMIT; i++) store.add({ voucher: voucher(i), scan: scan(i) })
    expect(store.add({ voucher: voucher(999), scan: scan(999) })).toBe('full')
    expect(store.getSnapshot()).toHaveLength(BATCH_LIMIT)
  })

  it('remove, limpa, marca incerteza e grava resultado por item', () => {
    const store = createBatchQueueStore(OWNER)
    store.add({ voucher: voucher(1), scan: scan(1) })
    store.add({ voucher: voucher(2), scan: scan(2) })
    store.markUncertain(['v1'])
    expect(store.getSnapshot()[0].status).toBe('uncertain')
    store.setResult('v2', { outcome: 'SUCCESS' } as never)
    expect(store.getSnapshot()[1]).toMatchObject({ status: 'done', result: { outcome: 'SUCCESS' } })
    store.remove('v1')
    expect(store.getSnapshot().map((i) => i.id)).toEqual(['v2'])
    store.clear()
    // v2 já foi baixado: "Limpar fila" não apaga o resultado dele.
    expect(store.getSnapshot().map((i) => i.id)).toEqual(['v2'])
    store.clearResolved()
    expect(store.getSnapshot()).toEqual([])
    expect(window.sessionStorage.getItem(KEY)).toBeNull()
  })

  it('notifica os assinantes e troca a referência só quando muda', () => {
    const store = createBatchQueueStore(OWNER)
    const listener = vi.fn()
    store.subscribe(listener)
    const before = store.getSnapshot()
    store.remove('inexistente')
    expect(store.getSnapshot()).toBe(before)
    expect(listener).not.toHaveBeenCalled()
    store.add({ voucher: voucher(1), scan: scan(1) })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot()).not.toBe(before)
  })

  it('persiste no sessionStorage e restaura com os mesmos itens e chaves', () => {
    const first = createBatchQueueStore(OWNER)
    first.add({ voucher: voucher(1), scan: scan(1) })
    const saved = JSON.parse(window.sessionStorage.getItem(KEY) ?? '{}')
    expect(saved).toMatchObject({
      version: BATCH_QUEUE_SCHEMA_VERSION,
      userId: 'u1',
      establishmentId: 'e1',
    })
    const reloaded = createBatchQueueStore(OWNER)
    expect(reloaded.getSnapshot()).toEqual(first.getSnapshot())
  })

  it('descarta JSON inválido ou de versão antiga', () => {
    window.sessionStorage.setItem(KEY, '{nao-json')
    expect(createBatchQueueStore(OWNER).getSnapshot()).toEqual([])
    window.sessionStorage.setItem(KEY, JSON.stringify({ version: 0, items: [{ id: 'x' }] }))
    expect(createBatchQueueStore(OWNER).getSnapshot()).toEqual([])
    expect(window.sessionStorage.getItem(KEY)).toBeNull()
  })

  it('funciona sem sessionStorage (só não persiste)', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const store = createBatchQueueStore(OWNER)
    expect(store.add({ voucher: voucher(1), scan: scan(1) })).toBe('added')
    expect(store.getSnapshot()).toHaveLength(1)
    getItem.mockRestore()
    setItem.mockRestore()
  })

  describe('restauração (PP-746)', () => {
    const T0 = Date.parse('2026-10-28T10:00:00.000Z')

    function seed(extra: object = {}) {
      const first = createBatchQueueStore(OWNER, () => T0)
      first.add({ voucher: voucher(1), scan: scan(1) })
      first.add({ voucher: voucher(2), scan: scan(2) })
      const raw = JSON.parse(window.sessionStorage.getItem(KEY) ?? '{}')
      window.sessionStorage.setItem(KEY, JSON.stringify({ ...raw, ...extra }))
      return first.getSnapshot()
    }

    it('mesmo usuário e estabelecimento, com menos de 12 h: volta com os mesmos itens e chaves, com aviso', () => {
      const saved = seed()
      const reloaded = createBatchQueueStore(OWNER, () => T0 + BATCH_QUEUE_MAX_AGE_MS - 1)
      expect(reloaded.getSnapshot()).toEqual(saved)
      expect(reloaded.getNotice()).toEqual({ kind: 'restored', count: 2 })
      reloaded.dismissNotice()
      expect(reloaded.getNotice()).toBeNull()
    })

    it('outro usuário: descarta, apaga o que estava gravado e avisa', () => {
      seed()
      const other = createBatchQueueStore({ ...OWNER, userId: 'u2' }, () => T0)
      expect(other.getSnapshot()).toEqual([])
      expect(other.getNotice()).toEqual({ kind: 'discarded' })
      expect(window.sessionStorage.getItem(KEY)).toBeNull()
    })

    it('outro estabelecimento gravado na mesma chave: descarta', () => {
      seed({ establishmentId: 'outro' })
      const reloaded = createBatchQueueStore(OWNER, () => T0)
      expect(reloaded.getSnapshot()).toEqual([])
      expect(reloaded.getNotice()).toEqual({ kind: 'discarded' })
    })

    it('com 12 h ou mais: descarta', () => {
      seed()
      const reloaded = createBatchQueueStore(OWNER, () => T0 + BATCH_QUEUE_MAX_AGE_MS)
      expect(reloaded.getSnapshot()).toEqual([])
      expect(reloaded.getNotice()).toEqual({ kind: 'discarded' })
    })

    it('item que estava enviando quando a página recarregou volta incerto, nunca na fila', () => {
      const first = createBatchQueueStore(OWNER, () => T0)
      first.add({ voucher: voucher(1), scan: scan(1) })
      first.markSending(['v1'], '2026-10-28T10:00:01.000Z')
      const reloaded = createBatchQueueStore(OWNER, () => T0)
      expect(reloaded.getSnapshot()[0]).toMatchObject({
        status: 'uncertain',
        occurredAt: '2026-10-28T10:00:01.000Z',
      })
    })

    it('Limpar fila dispensa o aviso; sem nada gravado não há aviso', () => {
      seed()
      const reloaded = createBatchQueueStore(OWNER, () => T0)
      reloaded.clear()
      expect(reloaded.getNotice()).toBeNull()
      expect(createBatchQueueStore(OWNER, () => T0).getNotice()).toBeNull()
    })

    it.each(['logout', 'session_revoked'] as const)('clearTokens(%s) remove a fila', (reason) => {
      resetBatchQueueStores()
      const store = getBatchQueueStore(OWNER)
      store.add({ voucher: voucher(1), scan: scan(1) })
      clearTokens(reason)
      expect(window.sessionStorage.getItem(KEY)).toBeNull()
      expect(getBatchQueueStore(OWNER).getSnapshot()).toEqual([])
    })

    it('fim de sessão remove a chave e esquece a cópia em memória', () => {
      resetBatchQueueStores()
      const store = getBatchQueueStore(OWNER)
      store.add({ voucher: voucher(1), scan: scan(1) })
      expect(window.sessionStorage.getItem(KEY)).not.toBeNull()
      clearStoredListStates()
      expect(window.sessionStorage.getItem(KEY)).toBeNull()
      expect(getBatchQueueStore(OWNER)).not.toBe(store)
      expect(getBatchQueueStore(OWNER).getSnapshot()).toEqual([])
    })
  })

  it('item em voo não sai por remove nem por clear', () => {
    const store = createBatchQueueStore(OWNER)
    store.add({ voucher: voucher(1), scan: scan(1) })
    store.add({ voucher: voucher(2), scan: scan(2) })
    store.markSending(['v1'], '2026-10-30T10:00:00.000Z')
    store.remove('v1')
    expect(store.getSnapshot().map((i) => i.id)).toEqual(['v1', 'v2'])
    store.clear()
    expect(store.getSnapshot().map((i) => i.id)).toEqual(['v1'])
  })

  it('renewKeys troca a chave, zera o occurredAt e volta a queued', () => {
    const store = createBatchQueueStore(OWNER)
    store.add({ voucher: voucher(1), scan: scan(1) })
    const before = store.getSnapshot()[0].idempotencyKey
    store.markSending(['v1'], '2026-10-30T10:00:00.000Z')
    store.renewKeys(['v1'])
    const [item] = store.getSnapshot()
    expect(item.idempotencyKey).not.toBe(before)
    expect(item).toMatchObject({ status: 'queued', occurredAt: undefined })
  })

  it('setResults grava vários itens numa única gravação e notificação', () => {
    const store = createBatchQueueStore(OWNER)
    store.add({ voucher: voucher(1), scan: scan(1) })
    store.add({ voucher: voucher(2), scan: scan(2) })
    const listener = vi.fn()
    store.subscribe(listener)
    store.setResults([
      { id: 'v1', result: { outcome: 'SUCCESS' } as never },
      { id: 'v2', result: { outcome: 'SUCCESS' } as never },
    ])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().every((i) => i.status === 'done')).toBe(true)
  })

  it('depois do fim de sessão, uma resposta tardia não regrava a fila', () => {
    const store = createBatchQueueStore(OWNER)
    store.add({ voucher: voucher(1), scan: scan(1) })
    store.markSending(['v1'], '2026-10-30T10:00:00.000Z')
    window.sessionStorage.clear()
    store.dispose()
    store.setResult('v1', { outcome: 'SUCCESS' } as never)
    expect(window.sessionStorage.getItem(KEY)).toBeNull()
  })
})
