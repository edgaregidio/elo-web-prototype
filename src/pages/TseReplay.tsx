import { useMemo, useRef, useState } from 'react'
import { PageHeader } from '../components/@core/PageHeader'
import { normalizeError } from '../lib/errors'
import { ReplayConfirmDialog } from '../features/sync-ops/components/ReplayConfirmDialog'
import { ReplayForm, type ReplayFormState } from '../features/sync-ops/components/ReplayForm'
import { ReplayJobPanel } from '../features/sync-ops/components/ReplayJobPanel'
import { useReplayContext } from '../features/sync-ops/hooks/use-replay-context'
import { useRequestReplay } from '../features/sync-ops/hooks/use-request-replay'
import { clearLastReplay, readLastReplay } from '../features/sync-ops/last-replay-storage'
import { parseReplayKeys } from '../features/sync-ops/parse-keys'
import { isUnconfirmedReplay, replayErrorMessage } from '../features/sync-ops/sync-ops-errors'
import type { ReplayAccepted } from '../features/sync-ops/types/sync-ops.types'

const EMPTY: ReplayFormState = { resource: '', keysText: '', reason: '' }

/** O mínimo do motivo antes de o contexto chegar (o mesmo default da API). */
const DEFAULT_REASON_MIN = 10

/**
 * Reenviar do TSE (PP-344): o superadmin cola as chaves, revisa o impacto,
 * confirma digitando a quantidade e acompanha o job do gav-tse.
 */
export function TseReplay() {
  const contextQuery = useReplayContext()
  const context = contextQuery.data
  const mutation = useRequestReplay()

  const [form, setForm] = useState<ReplayFormState>(EMPTY)
  const [confirming, setConfirming] = useState(false)
  // Volta ao job aceito nesta aba, se houver (ver `last-replay-storage`).
  const [accepted, setAccepted] = useState<ReplayAccepted | null>(readLastReplay)
  // Trava SÍNCRONA contra duplo clique: `isPending` só chega no próximo render.
  const inFlight = useRef(false)

  const parsed = useMemo(
    () => parseReplayKeys(form.keysText, context?.maxKeys ?? Number.POSITIVE_INFINITY),
    [form.keysText, context?.maxKeys],
  )
  const reasonMin = context?.reasonMinLength ?? DEFAULT_REASON_MIN
  const canReview =
    !!context &&
    form.resource !== '' &&
    parsed.valid.length > 0 &&
    parsed.invalid.length === 0 &&
    parsed.overLimit === 0 &&
    form.reason.trim().length >= reasonMin

  const resourceLabel = (value: string) =>
    context?.resources.find((r) => r.value === value)?.label ?? value

  const unconfirmed = mutation.isError && isUnconfirmedReplay(mutation.error)

  const confirm = () => {
    if (form.resource === '' || inFlight.current || unconfirmed) return
    inFlight.current = true
    mutation.mutate(
      { resource: form.resource, keys: parsed.valid, reason: form.reason.trim() },
      {
        onSuccess: (result) => {
          setAccepted(result)
          setConfirming(false)
          setForm(EMPTY)
        },
        onSettled: () => {
          inFlight.current = false
        },
      },
    )
  }

  const closeDialog = () => {
    setConfirming(false)
    mutation.reset()
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Administração' },
          { label: 'Reenviar do TSE' },
        ]}
        title="Reenviar do TSE"
        subtitle='Pede ao gav-tse que reenvie ao Elo registros específicos do TSE, por chave. Sem cursor e sem "tudo desde": só as chaves que você colar.'
      />

      {contextQuery.isError && (
        <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-bold text-red-700">
          {normalizeError(contextQuery.error).message}
        </p>
      )}

      {accepted ? (
        <ReplayJobPanel
          accepted={accepted}
          resourceLabel={resourceLabel(accepted.resource)}
          onNew={() => {
            clearLastReplay()
            setAccepted(null)
            mutation.reset()
          }}
        />
      ) : (
        <ReplayForm
          context={context}
          state={form}
          parsed={parsed}
          reasonMin={reasonMin}
          canReview={canReview}
          onChange={setForm}
          onReview={() => setConfirming(true)}
        />
      )}

      {confirming && context && form.resource !== '' && (
        <ReplayConfirmDialog
          context={context}
          count={parsed.valid.length}
          resourceLabel={resourceLabel(form.resource)}
          isGift={form.resource === 'gift'}
          isPending={mutation.isPending}
          errorMessage={mutation.isError ? replayErrorMessage(mutation.error) : null}
          locked={unconfirmed}
          onConfirm={confirm}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
