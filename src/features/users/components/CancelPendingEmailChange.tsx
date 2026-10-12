import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '../../../components/common/Dialog'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { updateUser } from '../api/users-api'
import type { User } from '../types/user.types'
import { USER_ACCESS_STATUS_MESSAGES } from '../user-errors'
import { handleUserVersionConflict, USER_WRITE_CODE_MESSAGES } from '../user-version-conflict'

const buttonBase =
  'cursor-pointer rounded-xl px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60'

/**
 * PP-250 — "Cancelar troca": o administrador retira a troca de e-mail pendente
 * de uma conta (`PATCH /users/{id}` com `{ cancelPendingEmail: true, version }`,
 * mesmo com o campo "E-mail" intocado). O link já enviado ao endereço novo
 * deixa de valer; o e-mail atual segue sendo o de entrar.
 *
 * `version`: lida NA HORA do clique, a mesma que o "Salvar" da página mandaria
 * — se a página está segurando uma versão antiga (colisão, PP-240), o
 * cancelamento também é recusado com 409, em vez de retirar uma troca que o
 * operador não viu. `onCancelled` recebe a conta devolvida pela API: a página
 * a aplica (sem troca pendente) como uma versão nova do servidor.
 */
export function CancelPendingEmailChange({
  userId,
  pendingEmail,
  version,
  onCancelled,
}: {
  userId: string
  pendingEmail: string
  version: () => number | undefined
  onCancelled: (user: User) => void | Promise<void>
}) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)

  const cancel = useMutation({
    mutationFn: () => {
      const current = version()
      return updateUser(userId, {
        cancelPendingEmail: true,
        ...(current !== undefined && { version: current }),
      })
    },
    // Trata o próprio erro (toast com o texto da tela): sem a flag, o default
    // do `MutationCache` mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (user) => {
      setConfirming(false)
      await onCancelled(user)
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
      notify.success(
        'Troca de e-mail cancelada',
        `O link enviado para ${pendingEmail} não vale mais. O e-mail atual continua sendo o de entrar.`,
      )
    },
    onError: (error) => {
      setConfirming(false)
      // 409 de versão: relê a conta (a página faz o rebase), como no "Salvar".
      handleUserVersionConflict(queryClient, userId, error)
      notify.error(
        'Não foi possível cancelar a troca',
        describeApiError(error, {
          byCode: { ...COMMON_API_ERROR_MESSAGES, ...USER_WRITE_CODE_MESSAGES },
          byStatus: USER_ACCESS_STATUS_MESSAGES,
          fallback: 'Tente novamente em instantes.',
        }),
      )
    },
  })

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={cancel.isPending}
        className={`${buttonBase} self-start border border-amber-500/40 text-amber-800 hover:bg-amber-500/10 dark:text-amber-300`}
      >
        Cancelar troca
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
                className={`${buttonBase} border border-border text-text-base`}
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => cancel.mutate()}
                disabled={cancel.isPending}
                className={`${buttonBase} bg-primary text-white hover:bg-primary-hover`}
              >
                {cancel.isPending ? 'Cancelando...' : 'Cancelar troca'}
              </button>
            </>
          }
        >
          <p>
            O link de confirmação já enviado para{' '}
            <strong className="break-all">{pendingEmail}</strong> deixa de funcionar, e o e-mail
            atual continua sendo o de entrar. Para trocar depois, é preciso pedir de novo.
          </p>
        </Dialog>
      )}
    </>
  )
}
