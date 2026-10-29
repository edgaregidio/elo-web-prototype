import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BATCH_LIMIT,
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
})
