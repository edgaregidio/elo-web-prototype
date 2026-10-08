import { useMemo, useState } from 'react'
import { normalizeError } from '../lib/errors'
import { ReplayConfirmDialog } from '../features/sync-ops/components/ReplayConfirmDialog'
import { ReplayForm, type ReplayFormState } from '../features/sync-ops/components/ReplayForm'
import { ReplayJobPanel } from '../features/sync-ops/components/ReplayJobPanel'
import { useReplayContext } from '../features/sync-ops/hooks/use-replay-context'
import { useRequestReplay } from '../features/sync-ops/hooks/use-request-replay'
import { parseReplayKeys } from '../features/sync-ops/parse-keys'
import type { ReplayAccepted } from '../features/sync-ops/types/sync-ops.types'

const EMPTY: ReplayFormState = { resource: '', keysText: '', reason: '' }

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
  const [accepted, setAccepted] = useState<ReplayAccepted | null>(null)

  const parsed = useMemo(
    () => parseReplayKeys(form.keysText, context?.maxKeys ?? Number.POSITIVE_INFINITY),
    [form.keysText, context?.maxKeys],
  )
  const reasonMin = context?.reasonMinLength ?? 10
  const canReview =
    !!context &&
    form.resource !== '' &&
    parsed.valid.length > 0 &&
    parsed.invalid.length === 0 &&
    parsed.overLimit === 0 &&
    form.reason.trim().length >= reasonMin

  const resourceLabel = (value: string) =>
    context?.resources.find((r) => r.value === value)?.label ?? value

  const confirm = () => {
    if (form.resource === '') return
    mutation.mutate(
      { resource: form.resource, keys: parsed.valid, reason: form.reason.trim() },
      {
        onSuccess: (result) => {
          setAccepted(result)
          setConfirming(false)
          setForm(EMPTY)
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
      <div>
        <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
          Reenviar do TSE
        </h1>
        <p className="text-sm md:text-base text-text-muted font-medium mt-1">
          Pede ao gav-tse que reenvie ao Elo registros específicos do TSE, por chave. Sem cursor e
          sem &quot;tudo desde&quot;: só as chaves que você colar.
        </p>
      </div>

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
            setAccepted(null)
            mutation.reset()
          }}
        />
      ) : (
        <ReplayForm
          context={context}
          state={form}
          parsed={parsed}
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
          errorMessage={mutation.error ? normalizeError(mutation.error).message : null}
          onConfirm={confirm}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
