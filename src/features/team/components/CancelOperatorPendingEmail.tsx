import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { Dialog } from '../../../components/common/Dialog'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'
import { updateOperator } from '../api/team-api'
import type { TeamMember } from '../types/team.types'

/**
 * PP-732 — "Cancelar troca pendente": retira o `pendingEmail` do operador
 * (`PATCH` com `{ cancelPendingEmail: true }`, sozinho: junto de `email` a API
 * recusa). O link já enviado deixa de valer; o e-mail atual segue entrando.
 * Equivalente de `CancelPendingEmailChange`, que é amarrado a `/users/:id`.
 */
export function CancelOperatorPendingEmail({
  establishmentId,
  member,
}: {
  establishmentId: string
  member: TeamMember
}) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const pending = member.pendingEmail?.trim()

  const cancel = useMutation({
    mutationFn: () => updateOperator(establishmentId, member.id, { cancelPendingEmail: true }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.team.detail(member.id), updated)
      void queryClient.invalidateQueries({ queryKey: queryKeys.team.lists() })
      notify.success(
        'Troca de e-mail cancelada',
        `O link enviado para ${pending} não vale mais. O e-mail atual continua sendo o de entrar.`,
      )
      setConfirming(false)
    },
    onError: (error) => {
      notify.error('Não foi possível cancelar a troca', normalizeError(error).message)
      setConfirming(false)
    },
  })

  if (!pending) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={cancel.isPending}
        className="cursor-pointer self-start rounded-xl border border-amber-500/40 px-4 py-2 text-sm font-bold text-amber-800 hover:bg-amber-500/10 disabled:opacity-60 dark:text-amber-300"
      >
        Cancelar troca pendente
      </button>
      {confirming && (
        <Dialog
          title="Cancelar a troca de e-mail?"
          dismissible={!cancel.isPending}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={cancel.isPending}
                className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base disabled:opacity-60"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => cancel.mutate()}
                disabled={cancel.isPending}
                className="cursor-pointer rounded-2xl bg-primary px-6 py-3 font-bold text-white disabled:opacity-60"
              >
                {cancel.isPending ? 'Cancelando…' : 'Cancelar troca'}
              </button>
            </>
          }
        >
          O link de confirmação já enviado para <strong className="break-all">{pending}</strong>{' '}
          deixa de funcionar, e o e-mail atual continua sendo o de entrar.
        </Dialog>
      )}
    </>
  )
}
