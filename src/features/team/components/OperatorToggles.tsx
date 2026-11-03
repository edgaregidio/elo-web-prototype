import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { Dialog } from '../../../components/common/Dialog'
import { normalizeError } from '../../../lib/errors'
import { queryKeys } from '../../../lib/query/query-keys'
import { updateOperator } from '../api/team-api'
import type { TeamMember, UpdateOperatorBody } from '../types/team.types'

type ToggleName = 'active' | 'appAccessEnabled'

const COPY: Record<
  ToggleName,
  {
    label: string
    hint: string
    confirmTitle: (next: boolean) => string
    confirmText: (next: boolean) => string
    confirmAction: (next: boolean) => string
  }
> = {
  active: {
    label: 'Conta ativa',
    hint: 'Desativada, a conta não entra nem pela web nem pelo aplicativo móvel.',
    confirmTitle: (next) => (next ? 'Reativar a conta?' : 'Desativar a conta?'),
    confirmText: (next) =>
      next
        ? 'O operador volta a poder entrar.'
        : 'Desativar a conta encerra as sessões do operador.',
    confirmAction: (next) => (next ? 'Reativar conta' : 'Desativar conta'),
  },
  appAccessEnabled: {
    label: 'Acesso ao aplicativo móvel',
    hint: 'Vale só para o celular. Desligar não bloqueia o navegador.',
    confirmTitle: (next) =>
      next ? 'Liberar o acesso ao aplicativo móvel?' : 'Bloquear o acesso ao aplicativo móvel?',
    confirmText: (next) =>
      next
        ? 'O operador volta a poder entrar pelo aplicativo móvel.'
        : 'Sem acesso ao aplicativo móvel o operador segue entrando pela web.',
    confirmAction: (next) => (next ? 'Liberar acesso' : 'Bloquear acesso'),
  },
}

/**
 * PP-729 — "Conta ativa" e "Acesso ao aplicativo móvel" do operador. Cada um
 * pede confirmação e só então envia o `PATCH`; o estado mostrado é sempre o do
 * servidor, então uma falha deixa o interruptor onde estava.
 */
export function OperatorToggles({
  establishmentId,
  member,
}: {
  establishmentId: string
  member: TeamMember
}) {
  const queryClient = useQueryClient()
  const [pending, setPending] = useState<ToggleName | null>(null)

  const update = useMutation({
    mutationFn: (body: UpdateOperatorBody) => updateOperator(establishmentId, member.id, body),
    meta: { skipGlobalErrorToast: true },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.team.detail(member.id), updated)
      void queryClient.invalidateQueries({ queryKey: queryKeys.team.lists() })
      notify.success('Operador atualizado')
      setPending(null)
    },
    onError: (error) => {
      notify.error('Alterar operador', normalizeError(error).message)
      setPending(null)
    },
  })

  const confirm = () => {
    if (!pending || update.isPending) return
    update.mutate({ [pending]: !member[pending] } as UpdateOperatorBody)
  }

  const names: ToggleName[] = ['active', 'appAccessEnabled']
  const next = pending ? !member[pending] : false

  return (
    <section
      aria-label="Acessos do operador"
      className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-6 shadow-sm"
    >
      {names.map((name) => {
        const checked = member[name]
        return (
          <div key={name} className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <span id={`toggle-${name}`} className="font-bold text-text-base">
                {COPY[name].label}
              </span>
              <span className="text-sm font-medium text-text-muted">{COPY[name].hint}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={checked}
              aria-labelledby={`toggle-${name}`}
              disabled={update.isPending}
              onClick={() => setPending(name)}
              className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-60 ${
                checked ? 'bg-primary' : 'bg-border'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${
                  checked ? 'left-6' : 'left-1'
                }`}
              />
            </button>
          </div>
        )
      })}
      {pending && (
        <Dialog
          title={COPY[pending].confirmTitle(next)}
          onClose={() => setPending(null)}
          dismissible={!update.isPending}
          actions={
            <>
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={update.isPending}
                className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirm}
                disabled={update.isPending}
                className="cursor-pointer rounded-2xl bg-primary px-6 py-3 font-bold text-white disabled:opacity-60"
              >
                {COPY[pending].confirmAction(next)}
              </button>
            </>
          }
        >
          {COPY[pending].confirmText(next)}
        </Dialog>
      )}
    </section>
  )
}
