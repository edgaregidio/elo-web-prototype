import { useSyncExternalStore } from 'react'
import {
  onSessionEndCleanup,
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

/** Uma fila gravada há mais que isso não volta: o voucher pode ter vencido ou sido baixado em outro caixa. */
export const BATCH_QUEUE_MAX_AGE_MS = 12 * 60 * 60 * 1000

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

/** O que a abertura da página encontrou no `sessionStorage` (PP-746). */
export type BatchQueueNotice = { kind: 'restored'; count: number } | { kind: 'discarded' }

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
  /** Aviso da restauração/descarte; fica até ser dispensado (ou a fila ser limpa). */
  getNotice: () => BatchQueueNotice | null
  dismissNotice: () => void
  add: (entry: { voucher: ReadVoucherDetails; scan: BatchItem['scan'] }) => AddResult
  remove: (id: string) => void
  clear: () => void
  /**
   * Chave nova e `occurredAt` zerado: o 409 de idempotência condena a chave
   * (repetir com ela falha igual), então o item volta a `queued` com outra.
   */
  renewKeys: (ids: readonly string[]) => void
  /** Encerra a gravação no `sessionStorage` (fim de sessão): a cópia em memória não escreve mais. */
  dispose: () => void
  /** Tira da fila os itens já respondidos (`done`): validados e recusas definitivas. */
  clearResolved: () => void
  /** Marca como `sending` e fixa o `occurredAt` (só se ainda não houver um). */
  markSending: (ids: readonly string[], occurredAt: string) => void
  markUncertain: (ids: readonly string[]) => void
  setStatus: (ids: readonly string[], status: BatchItemStatus) => void
  setResult: (id: string, result: ReadVoucherResult) => void
  /** Várias respostas de uma vez: uma única gravação e um único aviso aos assinantes. */
  setResults: (entries: ReadonlyArray<{ id: string; result: ReadVoucherResult }>) => void
}

interface Loaded {
  items: BatchItem[]
  notice: BatchQueueNotice | null
}

/**
 * Lê a fila gravada. Só volta se for do mesmo usuário e estabelecimento, da
 * versão atual do esquema e de menos de 12 h; o resto é apagado e vira o aviso
 * de descarte. Um item que estava `sending` quando a página recarregou pode ter
 * sido gravado: volta `uncertain`, nunca `queued`.
 */
function load(
  storageKey: string,
  owner: { userId: string; establishmentId: string },
  now: number,
): Loaded {
  const raw = readStoredListState(storageKey)
  if (!raw) return { items: [], notice: null }
  const discard = (): Loaded => {
    removeStoredListState(storageKey)
    return { items: [], notice: { kind: 'discarded' } }
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Persisted>
    const savedAt = Date.parse(parsed.savedAt ?? '')
    if (
      parsed.version !== BATCH_QUEUE_SCHEMA_VERSION ||
      !Array.isArray(parsed.items) ||
      parsed.userId !== owner.userId ||
      parsed.establishmentId !== owner.establishmentId ||
      Number.isNaN(savedAt) ||
      now - savedAt >= BATCH_QUEUE_MAX_AGE_MS
    ) {
      return discard()
    }
    const items = parsed.items.map((item) =>
      item.status === 'sending' ? { ...item, status: 'uncertain' as const } : item,
    )
    if (items.length === 0) return { items: [], notice: null }
    return { items, notice: { kind: 'restored', count: items.length } }
  } catch {
    return discard()
  }
}

/**
 * Fila do lote (PP-741): vive em memória e é espelhada no `sessionStorage`. Sem
 * storage (bloqueado/cheio) a fila continua funcionando, só não sobrevive a um
 * refresh. O snapshot só muda de referência quando a fila muda
 * (`useSyncExternalStore`).
 */
export function createBatchQueueStore(
  owner: { userId: string; establishmentId: string },
  now: () => number = Date.now,
): BatchQueueStore {
  const storageKey = batchQueueStorageKey(owner.establishmentId)
  const listeners = new Set<() => void>()
  const loaded = load(storageKey, owner, now())
  let items: readonly BatchItem[] = loaded.items
  let notice: BatchQueueNotice | null = loaded.notice
  let disposed = false

  const commit = (next: readonly BatchItem[]) => {
    items = next
    if (disposed) {
      // Fim de sessão: uma resposta tardia não pode regravar a fila da conta anterior.
    } else if (next.length === 0) {
      removeStoredListState(storageKey)
    } else {
      const payload: Persisted = {
        version: BATCH_QUEUE_SCHEMA_VERSION,
        userId: owner.userId,
        establishmentId: owner.establishmentId,
        savedAt: new Date(now()).toISOString(),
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
    getNotice: () => notice,
    dismissNotice() {
      if (notice === null) return
      notice = null
      listeners.forEach((listener) => listener())
    },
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
      // Item em voo não sai: a resposta dele ainda precisa de onde pousar.
      if (items.some((item) => item.id === id && item.status !== 'sending')) {
        commit(items.filter((item) => item.id !== id))
      }
    },
    clear() {
      notice = null
      // Em voo e `done` ficam: o primeiro ainda precisa de onde pousar a resposta; o
      // segundo é baixa feita, com resultado que o operador ainda não viu ("Concluir"
      // é quem os tira). "Limpar fila" só descarta o que ainda não foi baixado.
      const kept = items.filter((item) => item.status === 'sending' || item.status === 'done')
      if (items.length > kept.length) commit(kept)
      else listeners.forEach((listener) => listener())
    },
    dispose() {
      disposed = true
    },
    renewKeys: (ids) =>
      patch(ids, (item) => ({
        ...item,
        idempotencyKey: crypto.randomUUID(),
        occurredAt: undefined,
        status: 'queued',
      })),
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
    setResults(entries) {
      const byId = new Map(entries.map((entry) => [entry.id, entry.result]))
      patch([...byId.keys()], (item) => ({
        ...item,
        status: 'done',
        result: byId.get(item.id),
      }))
    },
  }
}

const stores = new Map<string, BatchQueueStore>()

const QUEUE_KEY_PREFIX = 'batch-queue:'

function clearPersistedQueues(): void {
  try {
    const storage = window.sessionStorage
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index)
      if (key?.startsWith(QUEUE_KEY_PREFIX)) storage.removeItem(key)
    }
  } catch {
    // Storage indisponível: não há o que limpar.
  }
}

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

// Fim de sessão (logout, expiração, outra aba): a cópia em memória não pode
// sobreviver para a próxima conta. O `sessionStorage` é limpo por
// `clearStoredListStates`, que dispara este mesmo gancho.
onSessionEndCleanup(() => {
  stores.forEach((store) => store.dispose())
  stores.clear()
  clearPersistedQueues()
})

export function useBatchQueue(store: BatchQueueStore): readonly BatchItem[] {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}

export function useBatchQueueNotice(store: BatchQueueStore): BatchQueueNotice | null {
  return useSyncExternalStore(store.subscribe, store.getNotice, store.getNotice)
}
