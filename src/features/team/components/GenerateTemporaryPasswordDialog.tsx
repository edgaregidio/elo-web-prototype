import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Dialog } from '../../../components/common/Dialog'
import { normalizeError } from '../../../lib/errors'
import type { TemporaryPasswordResponse } from '../../users/types/user.types'
import { temporaryOperatorPassword } from '../api/team-api'
import type { TeamMember } from '../types/team.types'
import { TemporaryPasswordDialog } from './TemporaryPasswordDialog'

/**
 * PP-734 — "Gerar senha temporária": confirma (a senha atual deixa de valer
 * AGORA), gera no servidor e mostra a nova UMA vez, com validade, contagem
 * regressiva e "Copiar". A senha vive só neste estado local.
 */
export function GenerateTemporaryPasswordDialog({
  establishmentId,
  member,
  onClose,
}: {
  establishmentId: string
  member: TeamMember
  onClose: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<TemporaryPasswordResponse | null>(null)

  const issue = useMutation({
    mutationFn: () => temporaryOperatorPassword(establishmentId, member.id),
    meta: { skipGlobalErrorToast: true },
    // Sem `gcTime` curto a senha ficaria no cache da mutation.
    gcTime: 0,
    onSuccess: (result) => setIssued(result),
    onError: (err) => setError(normalizeError(err).message),
  })

  if (issued) {
    return (
      <TemporaryPasswordDialog
        email={member.email}
        password={issued.temporaryPassword}
        expiresAt={issued.expiresAt}
        expiresInSeconds={issued.expiresInSeconds}
        onClose={onClose}
      />
    )
  }

  return (
    <Dialog
      title="Gerar senha temporária?"
      dismissible={!issue.isPending}
      onClose={onClose}
      actions={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={issue.isPending}
            className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null)
              issue.mutate()
            }}
            disabled={issue.isPending}
            className="cursor-pointer rounded-2xl bg-primary px-6 py-3 font-bold text-white disabled:opacity-60"
          >
            {issue.isPending ? 'Gerando…' : 'Gerar senha'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          A senha atual deixa de valer agora. A nova aparece uma única vez e o operador a troca ao
          entrar.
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
