import { useSyncExternalStore } from 'react'
import {
  readStoredListState,
  removeStoredListState,
  writeStoredListState,
} from '../../../lib/list-state-storage'
import { isQuantitativeVoucher } from '../../vouchers/voucher-value'
import type { ReadVoucherDetails, ReadVoucherResult, ScanInput } from '../types/validation.types'

/** Muda quando o formato do JSON muda: o formato antigo é descartado, não migrado. */
export const BATCH_QUEUE_SCHEMA_VERSION = 1

/** Mesmo teto do `VALIDATION_BATCH_LIMIT` da API. */
export const BATCH_LIMIT = 100

/** A partir daqui a tela avisa que lotes grandes demoram mais. */
export const BATCH_WARNING_AT = 50

export type BatchItemStatus = 'queued' | 'sending' | 'uncertain' | 'done'

export interface BatchItem {
  /** O `voucher.id`: é a chave da duplicata. */
  id: string
  /** Nasce na entrada na fila e é a mesma em toda tentativa de baixa. */
  idempotencyKey: string
  scan: Extract<ScanInput, { method: 'QR' }>
  voucher: ReadVoucherDetails
  addedAt: string
  /** Fixado no primeiro envio e reaproveitado no reenvio: o corpo do replay precisa ser idêntico. */
  occurredAt?: string
  status: BatchItemStatus
  /** Resposta do `CONSUME` para este item, quando houve. */
  result?: ReadVoucherResult
}

export type AddResult = 'added' | 'duplicate' | 'full'

interface Persisted {
  version: number
  userId: string
  establishmentId: string
  savedAt: string
  items: BatchItem[]
}

export interface BatchSummary {
  count: number
  /** Cortesias (referência quantitativa): contadas, nunca somadas. */
  courtesyCount: number
  /** Soma em centavos inteiros dos itens que não são cortesia; `null` quando o total não é pedido. */
  totalCents: number | null
}

/**
 * Contagem e total da fila. A soma é de inteiros em centavos (sem ponto
 * flutuante) e só é calculada com `withTotal` — sem a permissão de totais o
 * valor nem chega a ser somado.
 */
export function summarizeBatch(items: readonly BatchItem[], withTotal: boolean): BatchSummary {
  let courtesyCount = 0
  let totalCents = 0
  for (const item of items) {
    if (isQuantitativeVoucher(item.voucher)) {
      courtesyCount += 1
    } else if (withTotal) {
      totalCents += item.voucher.valueSnapshotCents
    }
  }
  return { count: items.length, courtesyCount, totalCents: withTotal ? totalCents : null }
}

export const batchQueueStorageKey = (establishmentId: string) => `batch-queue:${establishmentId}`

export interface BatchQueueStore {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => readonly BatchItem[]
  add: (entry: { voucher: ReadVoucherDetails; scan: BatchItem['scan'] }) => AddResult
  remove: (id: string) => void
  clear: () => void
  /** Tira da fila os itens já respondidos (`done`): validados e recusas definitivas. */
  clearResolved: () => void
  /** Marca como `sending` e fixa o `occurredAt` (só se ainda não houver um). */
  markSending: (ids: readonly string[], occurredAt: string) => void
  markUncertain: (ids: readonly string[]) => void
  setStatus: (ids: readonly string[], status: BatchItemStatus) => void
  setResult: (id: string, result: ReadVoucherResult) => void
}

function load(storageKey: string): BatchItem[] {
  const raw = readStoredListState(storageKey)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as Partial<Persisted>
    if (parsed.version !== BATCH_QUEUE_SCHEMA_VERSION || !Array.isArray(parsed.items)) {
      removeStoredListState(storageKey)
      return []
    }
    return parsed.items
  } catch {
    removeStoredListState(storageKey)
    return []
  }
}

/**
 * Fila do lote (PP-741): vive em memória e é espelhada no `sessionStorage`. Sem
 * storage (bloqueado/cheio) a fila continua funcionando, só não sobrevive a um
 * refresh. O snapshot só muda de referência quando a fila muda
 * (`useSyncExternalStore`).
 */
export function createBatchQueueStore(owner: {
  userId: string
  establishmentId: string
}): BatchQueueStore {
  const storageKey = batchQueueStorageKey(owner.establishmentId)
  const listeners = new Set<() => void>()
  let items: readonly BatchItem[] = load(storageKey)

  const commit = (next: readonly BatchItem[]) => {
    items = next
    if (next.length === 0) {
      removeStoredListState(storageKey)
    } else {
      const payload: Persisted = {
        version: BATCH_QUEUE_SCHEMA_VERSION,
        userId: owner.userId,
        establishmentId: owner.establishmentId,
        savedAt: new Date().toISOString(),
        items: [...next],
      }
      writeStoredListState(storageKey, JSON.stringify(payload))
    }
    listeners.forEach((listener) => listener())
  }

  const patch = (ids: readonly string[], change: (item: BatchItem) => BatchItem) => {
    if (!items.some((item) => ids.includes(item.id))) return
    commit(items.map((item) => (ids.includes(item.id) ? change(item) : item)))
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => items,
    add({ voucher, scan }) {
      if (items.some((item) => item.id === voucher.id)) return 'duplicate'
      if (items.length >= BATCH_LIMIT) return 'full'
      commit([
        ...items,
        {
          id: voucher.id,
          idempotencyKey: crypto.randomUUID(),
          scan,
          voucher,
          addedAt: new Date().toISOString(),
          status: 'queued',
        },
      ])
      return 'added'
    },
    remove(id) {
      if (items.some((item) => item.id === id)) commit(items.filter((item) => item.id !== id))
    },
    clear() {
      if (items.length > 0) commit([])
    },
    clearResolved() {
      if (items.some((item) => item.status === 'done')) {
        commit(items.filter((item) => item.status !== 'done'))
      }
    },
    markSending: (ids, occurredAt) =>
      patch(ids, (item) => ({
        ...item,
        status: 'sending',
        occurredAt: item.occurredAt ?? occurredAt,
      })),
    markUncertain: (ids) => patch(ids, (item) => ({ ...item, status: 'uncertain' })),
    setStatus: (ids, status) => patch(ids, (item) => ({ ...item, status })),
    setResult: (id, result) => patch([id], (item) => ({ ...item, status: 'done', result })),
  }
}

const stores = new Map<string, BatchQueueStore>()

/** Uma instância por usuário + estabelecimento: componentes diferentes veem a mesma fila. */
export function getBatchQueueStore(owner: {
  userId: string
  establishmentId: string
}): BatchQueueStore {
  const key = `${owner.userId}:${owner.establishmentId}`
  let store = stores.get(key)
  if (!store) {
    store = createBatchQueueStore(owner)
    stores.set(key, store)
  }
  return store
}

/** Só para testes: esquece as instâncias em memória (o `sessionStorage` é de quem chama). */
export function resetBatchQueueStores(): void {
  stores.clear()
}

export function useBatchQueue(store: BatchQueueStore): readonly BatchItem[] {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
