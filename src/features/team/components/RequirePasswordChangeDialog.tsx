import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { Dialog } from '../../../components/common/Dialog'
import { normalizeError } from '../../../lib/errors'
import { resetOperatorPassword } from '../api/team-api'
import type { TeamMember } from '../types/team.types'

/**
 * PP-734 — "Exigir nova senha": o operador mantém a senha atual e a troca no
 * próximo login (`POST …/password-reset`, 204). Não é resposta a vazamento: para
 * isso, a senha temporária.
 */
export function RequirePasswordChangeDialog({
  establishmentId,
  member,
  onClose,
}: {
  establishmentId: string
  member: TeamMember
  onClose: () => void
}) {
  const [error, setError] = useState<string | null>(null)

  const reset = useMutation({
    mutationFn: () => resetOperatorPassword(establishmentId, member.id),
    meta: { skipGlobalErrorToast: true },
    onSuccess: () => {
      notify.success(
        'Nova senha exigida',
        'O operador troca a senha no próximo login. A senha atual vale até lá.',
      )
      onClose()
    },
    onError: (err) => setError(normalizeError(err).message),
  })

  return (
    <Dialog
      title="Exigir nova senha?"
      dismissible={!reset.isPending}
      onClose={onClose}
      actions={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={reset.isPending}
            className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null)
              reset.mutate()
            }}
            disabled={reset.isPending}
            className="cursor-pointer rounded-2xl bg-primary px-6 py-3 font-bold text-white disabled:opacity-60"
          >
            {reset.isPending ? 'Enviando…' : 'Exigir nova senha'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          A senha atual de <strong className="break-all text-text-base">{member.email}</strong>{' '}
          continua válida até o próximo login. Nele, o operador precisa trocá-la.
        </p>
        {error && (
          <p role="alert" className="font-semibold text-red-500">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}
