import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '../../../components/common/Dialog'
import { notify } from '../../../components/@core/CustomToast'
import { useAuth } from '../../auth/context/use-auth'
import { isSessionEndError } from '../../../lib/api/api-client'
import { isWriteOutcomeUnknown } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { sameEmail } from '../../../lib/email'
import { updateUser } from '../api/users-api'
import type { User } from '../types/user.types'
import { USER_ACCESS_STATUS_MESSAGES } from '../user-errors'
import { handleUserVersionConflict, USER_WRITE_CODE_MESSAGES } from '../user-version-conflict'

const buttonBase =
  'cursor-pointer rounded-xl px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45'

/**
 * PP-250 — "Cancelar troca": o administrador retira a troca de e-mail pendente
 * de uma conta (`PATCH /users/{id}` com `{ cancelPendingEmail: true, version }`,
 * mesmo com o campo "E-mail" intocado). O link já enviado ao endereço novo
 * deixa de valer; o e-mail atual segue sendo o de entrar.
 *
 * `version`: lida NA HORA do clique, a mesma que o "Salvar" da página mandaria
 * — se a página está segurando uma versão antiga (colisão, PP-240), o
 * cancelamento também é recusado com 409, em vez de retirar uma troca que o
 * operador não viu.
 *
 * A conta devolvida pela API (sem troca pendente, `version` nova) entra no
 * cache do detalhe, e o efeito de hidratação da página a aplica como qualquer
 * versão nova do servidor. ANTES dessa escrita, `onBeforeApply(user)` deixa a
 * página passar a pendência de referência ao valor novo — a retirada foi feita
 * AQUI, não é a troca de outro administrador colidindo com o campo. A ordem
 * importa: depois do cache, o rebase já teria acusado a colisão.
 *
 * A própria conta: o perfil do `AuthContext` é relido, para o aviso do topo
 * soltar a troca retirada.
 */
export function CancelPendingEmailChange({
  userId,
  pendingEmail,
  version,
  onBeforeApply,
  inactive = false,
}: {
  userId: string
  pendingEmail: string
  version: () => number | undefined
  onBeforeApply: (user: User) => void
  /**
   * A conta está desativada: a desativação encerrou o link da troca, que só
   * seria emitido de novo na reativação — o texto não fala de link "enviado".
   */
  inactive?: boolean
}) {
  const queryClient = useQueryClient()
  const { user: signedIn, refreshProfile } = useAuth()
  const isSelf = signedIn?.id === userId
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
      onBeforeApply(user)
      // Um GET do detalhe em voo pode trazer a conta de ANTES da retirada:
      // cancelado, ele não a reverte. Sem `await` entre o cancelamento e a
      // escrita, nenhum GET novo entra.
      await queryClient.cancelQueries({ queryKey: queryKeys.users.detail(userId), exact: true })
      queryClient.setQueryData(queryKeys.users.detail(userId), user)
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
      if (isSelf) void refreshProfile()
      // A troca já tinha sido CONFIRMADA (pelo link) antes do clique: o
      // cancelamento sem nada pendente é um 200 sem efeito, e a `version` nem
      // se move — a resposta é a única pista. O e-mail atual já é o pedido:
      // dizer "cancelada" seria falso.
      if (!user.pendingEmail?.trim() && sameEmail(user.email, pendingEmail)) {
        notify.info(
          'A troca já tinha sido confirmada',
          `${user.email?.trim()} é o e-mail de entrada.`,
        )
        return
      }
      notify.success(
        'Troca de e-mail cancelada',
        inactive
          ? `A troca para ${pendingEmail} foi retirada; nenhum link será enviado na reativação. O e-mail atual continua sendo o de entrar.`
          : `O link enviado para ${pendingEmail} não vale mais. O e-mail atual continua sendo o de entrar.`,
      )
    },
    onError: (error) => {
      setConfirming(false)
      // Fim de sessão: o login já diz por quê — nada de toast por cima.
      if (isSessionEndError(error)) return
      // Sem resposta confiável (rede, timeout, 5xx): a retirada pode ter
      // valido. Relê a conta, e a tela mostra o estado real.
      if (isWriteOutcomeUnknown(error)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
        // A própria conta: o aviso do topo também pode estar velho.
        if (isSelf) void refreshProfile()
      }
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
          {inactive ? (
            <p>
              A troca para <strong className="break-all">{pendingEmail}</strong> é retirada, e
              nenhum link será enviado na reativação. O e-mail atual continua sendo o de entrar.
              Para trocar depois, é preciso pedir de novo.
            </p>
          ) : (
            <p>
              O link de confirmação já enviado para{' '}
              <strong className="break-all">{pendingEmail}</strong> deixa de funcionar, e o e-mail
              atual continua sendo o de entrar. Para trocar depois, é preciso pedir de novo.
            </p>
          )}
        </Dialog>
      )}
    </>
  )
}
