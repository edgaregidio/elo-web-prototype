import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { Dialog } from '../../../components/common/Dialog'
import { isValidEmail, sameEmail } from '../../../lib/email'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'
import { updateOperator } from '../api/team-api'
import { emailChangeRequestedMessage, emailRegisteredMessage } from '../email-messages'
import type { TeamMember } from '../types/team.types'

/**
 * PP-732 — cadastra (operador sem e-mail) ou troca (com e-mail) o e-mail de
 * acesso do operador. Com e-mail atual a troca fica pendente até o endereço
 * novo confirmar o link; sem ele, a API grava direto. Enviar o e-mail atual
 * não dispara `PATCH`.
 */
export function OperatorEmailDialog({
  establishmentId,
  member,
  onClose,
}: {
  establishmentId: string
  member: TeamMember
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  const hasEmail = Boolean(member.email)
  const trimmed = value.trim()
  const normalized = trimmed.toLowerCase()
  const isCurrent = hasEmail && sameEmail(member.email, trimmed)
  const invalid = trimmed !== '' && !isValidEmail(trimmed)
  const canSubmit = trimmed !== '' && !invalid && !isCurrent

  const update = useMutation({
    mutationFn: () => updateOperator(establishmentId, member.id, { email: normalized }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.team.detail(member.id), updated)
      void queryClient.invalidateQueries({ queryKey: queryKeys.team.lists() })
      if (updated.pendingEmail) {
        notify.success(
          'Troca de e-mail solicitada',
          emailChangeRequestedMessage(updated.pendingEmail, updated.email ?? member.email ?? ''),
        )
      } else if (updated.email) {
        notify.success('E-mail cadastrado', emailRegisteredMessage(updated.email))
      } else {
        notify.success('Operador atualizado')
      }
      onClose()
    },
    onError: (err) => setError(normalizeError(err).message),
  })

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSubmit || update.isPending) return
    setError(null)
    update.mutate()
  }

  const hint = isCurrent
    ? 'É o e-mail atual'
    : invalid
      ? 'Informe um e-mail válido.'
      : hasEmail
        ? `O operador continua entrando com ${member.email} até o endereço novo confirmar o link.`
        : 'Este será o e-mail com que o operador entra.'

  return (
    <Dialog
      title={hasEmail ? 'Trocar e-mail' : 'Cadastrar e-mail'}
      dismissible={!update.isPending}
      onClose={onClose}
      actions={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={update.isPending}
            className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base disabled:opacity-45"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="operator-email-form"
            disabled={!canSubmit || update.isPending}
            className="cursor-pointer rounded-xl bg-primary px-6 py-3 font-bold text-white disabled:opacity-45"
          >
            {update.isPending ? 'Enviando…' : hasEmail ? 'Trocar e-mail' : 'Cadastrar e-mail'}
          </button>
        </>
      }
    >
      <form id="operator-email-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        <label htmlFor="operator-email" className="font-bold text-text-base">
          {hasEmail ? 'Novo e-mail' : 'E-mail'}
        </label>
        <input
          id="operator-email"
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={255}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError(null)
          }}
          aria-describedby="operator-email-hint"
          className="w-full rounded-2xl border border-border bg-surface px-4 py-3 font-semibold text-text-base outline-none focus:border-primary"
        />
        <p id="operator-email-hint" className="text-sm font-medium text-text-muted">
          {hint}
        </p>
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-500">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}
