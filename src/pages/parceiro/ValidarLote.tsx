import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Dialog } from '../../components/common/Dialog'
import { PageHeader } from '../../components/@core/PageHeader'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { useAuth } from '../../features/auth/context/use-auth'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { PARTNER_TODAY_QUERY_KEY } from '../../features/partner/query-keys'
import {
  NOTICE_MS,
  DUPLICATE_MESSAGE,
  CODE_REFUSED_MESSAGE,
  LARGE_BATCH_WARNING,
  restoredMessage,
  DISCARDED_MESSAGE,
  UNCERTAIN_MESSAGE,
  UNCERTAIN_REMOVE_WARNING,
  QUEUE_FULL_MESSAGE,
} from '../../features/validation/batch/batch-messages'
import { BatchFooter } from '../../features/validation/batch/BatchFooter'
import { BatchQueue } from '../../features/validation/batch/BatchQueue'
import { BatchResult } from '../../features/validation/batch/BatchResult'
import {
  BATCH_LIMIT,
  BATCH_WARNING_AT,
  getBatchQueueStore,
  type BatchItem,
  summarizeBatch,
  useBatchQueue,
  useBatchQueueNotice,
} from '../../features/validation/batch/batch-queue-store'
import { QrInput } from '../../features/validation/components/QrInput'
import { ValidationResult } from '../../features/validation/components/ValidationResult'
import { useConsumeBatch } from '../../features/validation/batch/use-consume-batch'
import { useReadVoucher } from '../../features/validation/hooks/use-read-voucher'
import { readScanMode, writeScanMode } from '../../features/validation/scan-mode'
import type { ScanMode } from '../../features/validation/scan-mode'
import type { ReadVoucherResult, ScanInput } from '../../features/validation/types/validation.types'

type Notice = { kind: 'text'; text: string } | { kind: 'refused'; result: ReadVoucherResult }

/**
 * `/parceiro/validar/lote` (PP-741): cada QR lido passa pelo `READ`; só `SUCCESS`
 * entra na fila (com a própria `idempotency_key`). Recusa e duplicata viram aviso
 * de 5 s e a leitura segue com o foco no campo. Não há entrada por código.
 */
export function ValidarLote() {
  const { user } = useAuth()
  const { can } = usePermission()
  const { mutateAsync } = useReadVoucher()
  const store = getBatchQueueStore({
    userId: user?.id ?? '',
    establishmentId: user?.establishmentId ?? '',
  })
  const items = useBatchQueue(store)
  const queueNotice = useBatchQueueNotice(store)
  const consume = useConsumeBatch(store)
  // Itens já respondidos (`done`) ficam na fila até o resultado ser concluído (PP-744).
  const pending = items.filter((item) => item.status !== 'done')
  const resolved = items.filter((item) => item.status === 'done')
  const uncertain = items.filter((item) => item.status === 'uncertain')
  // Confirmar manda só os `queued`; o incerto tem o próprio "tentar de novo" (mesma chave, `replayed`).
  const sendable = pending.filter((item) => item.status === 'queued')
  const queryClient = useQueryClient()
  // Remonta o campo (foco + limpeza) ao concluir o resultado.
  const [fieldKey, setFieldKey] = useState(0)
  const full = items.length >= BATCH_LIMIT
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [removing, setRemoving] = useState<BatchItem | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [mode, setMode] = useState<ScanMode>(readScanMode)
  const [lastPayload, setLastPayload] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showNotice = useCallback((next: Notice) => {
    if (timer.current !== null) clearTimeout(timer.current)
    setNotice(next)
    timer.current = setTimeout(() => {
      timer.current = null
      setNotice(null)
    }, NOTICE_MS)
  }, [])

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current)
    },
    [],
  )

  const chooseMode = (next: ScanMode) => {
    setMode(next)
    writeScanMode(next)
  }

  const onRead = useCallback(
    async (scan: ScanInput) => {
      if (scan.method !== 'QR') {
        showNotice({ kind: 'text', text: CODE_REFUSED_MESSAGE })
        return
      }
      setLastPayload(scan.qr_payload)
      if (store.getSnapshot().length >= BATCH_LIMIT) {
        showNotice({ kind: 'text', text: QUEUE_FULL_MESSAGE })
        return
      }
      const result = await mutateAsync(scan)
      if (result.outcome !== 'SUCCESS' || !result.voucher_details) {
        showNotice({ kind: 'refused', result })
        return
      }
      const added = store.add({ voucher: result.voucher_details, scan })
      if (added === 'duplicate') {
        showNotice({ kind: 'text', text: DUPLICATE_MESSAGE })
      } else if (added === 'full') {
        showNotice({ kind: 'text', text: QUEUE_FULL_MESSAGE })
      } else {
        setNotice(null)
        setHighlightId(result.voucher_details.id)
      }
    },
    [mutateAsync, showNotice, store],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Validar em lote' }]}
        title="Validar em lote"
        subtitle={
          mode === 'webcam'
            ? 'Aponte o QR de cada voucher para a webcam.'
            : 'Leia o QR de cada voucher com a pistola.'
        }
      />
      <div role="group" aria-label="Forma de leitura" className="flex gap-2">
        {(['gun', 'webcam'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => chooseMode(m)}
            className={`min-h-11 rounded-full border py-2 px-5 text-sm font-semibold uppercase ${
              mode === m
                ? 'border-primary bg-primary text-white'
                : 'border-border bg-card text-text-base hover:bg-surface'
            }`}
          >
            {m === 'gun' ? 'Pistola' : 'Webcam'}
          </button>
        ))}
      </div>
      {/* `canConsumeByCode` ligado só para o código chegar a `onRead`, que o recusa. */}
      {full ? (
        <p role="alert" className="text-sm font-bold text-amber-800 dark:text-amber-400">
          {QUEUE_FULL_MESSAGE}
        </p>
      ) : (
        <QrInput
          key={fieldKey}
          canConsumeByCode
          onRead={onRead}
          source={mode}
          blockedPayload={lastPayload}
          onUseGun={() => chooseMode('gun')}
        />
      )}
      {items.length >= BATCH_WARNING_AT && !full && (
        <p role="status" className="text-sm font-bold text-amber-800 dark:text-amber-400">
          {LARGE_BATCH_WARNING}
        </p>
      )}
      {notice &&
        (notice.kind === 'text' ? (
          <p role="alert" className="text-sm font-bold text-amber-800 dark:text-amber-400">
            {notice.text}
          </p>
        ) : (
          <ValidationResult result={notice.result} onRetry={() => setNotice(null)} compact />
        ))}
      {queueNotice && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm font-bold text-amber-800 dark:text-amber-400">
            {queueNotice.kind === 'restored'
              ? restoredMessage(queueNotice.count)
              : DISCARDED_MESSAGE}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => store.dismissNotice()}
              className="min-h-11 rounded-full border border-border bg-card px-4 text-xs font-semibold uppercase text-text-base hover:bg-surface"
            >
              Entendi
            </button>
            {queueNotice.kind === 'restored' && (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                className="min-h-11 rounded-full border border-border bg-card px-4 text-xs font-semibold uppercase text-text-base hover:bg-surface"
              >
                Limpar fila
              </button>
            )}
          </div>
        </div>
      )}
      {uncertain.length > 0 && (
        <p role="alert" className="text-sm font-bold text-amber-800 dark:text-amber-400">
          {UNCERTAIN_MESSAGE}
        </p>
      )}
      <BatchResult
        items={resolved}
        pendingCount={uncertain.length}
        retrying={consume.isPending}
        onRetryPending={() => consume.mutate(uncertain)}
        onConclude={() => {
          store.clearResolved()
          void queryClient.invalidateQueries({ queryKey: PARTNER_TODAY_QUERY_KEY })
          setFieldKey((k) => k + 1)
        }}
      />
      <BatchQueue
        items={pending}
        highlightId={highlightId}
        onRemove={(item) =>
          item.status === 'uncertain' ? setRemoving(item) : store.remove(item.id)
        }
      />
      <BatchFooter
        summary={summarizeBatch(pending, can('canViewMonthlyHistory'))}
        disabled={consume.isPending}
        // Sem nada em `queued` o botão fica desabilitado (BatchFooter) em vez de mandar um POST vazio.
        onConfirm={sendable.length > 0 ? () => consume.mutate(sendable) : undefined}
        onClear={() => setConfirmingClear(true)}
      />
      {removing && (
        <Dialog
          title="Remover da fila?"
          onClose={() => setRemoving(null)}
          actions={
            <>
              <button
                type="button"
                onClick={() => setRemoving(null)}
                className="min-h-11 rounded-2xl border border-border px-6 py-3 font-bold text-text-muted hover:bg-border/50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  store.remove(removing.id)
                  setRemoving(null)
                }}
                className="min-h-11 rounded-xl bg-primary px-6 py-3 font-bold text-white hover:bg-primary-hover"
              >
                Remover mesmo assim
              </button>
            </>
          }
        >
          <p className="text-sm text-text-muted">{UNCERTAIN_REMOVE_WARNING}</p>
        </Dialog>
      )}
      {confirmingClear && (
        <Dialog
          title="Limpar a fila?"
          onClose={() => setConfirmingClear(false)}
          actions={
            <>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="min-h-11 rounded-2xl border border-border px-6 py-3 font-bold text-text-muted hover:bg-border/50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  store.clear()
                  setConfirmingClear(false)
                }}
                className="min-h-11 rounded-xl bg-primary px-6 py-3 font-bold text-white hover:bg-primary-hover"
              >
                Limpar fila
              </button>
            </>
          }
        >
          <p className="text-sm text-text-muted">
            {uncertain.length > 0
              ? `${UNCERTAIN_REMOVE_WARNING} (${uncertain.length} nessa situação)`
              : `Os ${items.length} vouchers lidos saem da fila. Nada foi baixado, então nenhuma entrega é desfeita.`}
          </p>
        </Dialog>
      )}
    </div>
  )
}
