import { useState } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Check, ClipboardList, Info, X } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { usePermission } from '../features/auth/hooks/use-permission'
import { usePermissionPresentation } from '../features/auth/hooks/use-permission-presentation'
import {
  approveGrantRequest,
  cancelGrantRequest,
  GRANT_REQUEST_STATUSES,
  listGrantRequests,
  rejectGrantRequest,
  type GrantRequest,
  type GrantRequestStatus,
} from '../features/users/api/grant-requests-api'
import { getUser } from '../features/users/api/users-api'
import { grantRequestApprovalErrorMessages } from '../features/users/grant-errors'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { queryKeys } from '../lib/query/query-keys'

const STATUS_LABEL: Record<GrantRequestStatus, string> = {
  PENDING: 'Pendente',
  APPROVED: 'Aprovado',
  REJECTED: 'Recusado',
  EXPIRED: 'Expirado',
  CANCELLED: 'Cancelado',
}

const STATUS_STYLE: Record<GrantRequestStatus, string> = {
  PENDING: 'bg-amber-500/10 text-amber-600',
  APPROVED: 'bg-green-500/10 text-green-600',
  REJECTED: 'bg-red-500/10 text-red-600',
  EXPIRED: 'bg-border/60 text-text-muted',
  CANCELLED: 'bg-border/60 text-text-muted',
}

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function GrantRequests() {
  const { labelOf, namedLabelOf } = usePermissionPresentation()
  const queryClient = useQueryClient()
  const { user, hasPermission } = usePermission()
  const canDecide = hasPermission('canApproveGrantRequests')
  const [status, setStatus] = useState<GrantRequestStatus | ''>('PENDING')
  const [notes, setNotes] = useState<Record<string, string>>({})

  const requests = useQuery({
    queryKey: queryKeys.grantRequests.list(status || undefined),
    queryFn: () => listGrantRequests(status || undefined),
  })

  // Só o id do beneficiário vem na lista: o nome sai da mesma query de rótulo
  // que a trilha de senhas usa, uma busca por usuário, em cache.
  const userIds = [...new Set((requests.data?.items ?? []).map((request) => request.userId))]
  const labelQueries = useQueries({
    queries: userIds.map((id) => ({
      queryKey: queryKeys.users.label(id),
      queryFn: async () => {
        const target = await getUser(id)
        // PP-250: o e-mail é a identidade; o `login` só numa conta legada.
        return target.name || target.email || target.login
      },
      retry: false,
      staleTime: 30 * 60_000,
      refetchOnWindowFocus: false,
    })),
  })
  const labels = new Map<string, string>()
  userIds.forEach((id, index) => {
    const label = labelQueries[index]?.data
    if (label) labels.set(id, label)
  })

  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => {
      const note = notes[id]?.trim() || undefined
      return approve ? approveGrantRequest(id, note) : rejectGrantRequest(id, note)
    },
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (_result, { approve }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.grantRequests.all })
      // Aprovar cria as concessões: o histórico do usuário precisa refazer.
      if (approve) await queryClient.invalidateQueries({ queryKey: ['users'] })
      notify.success(approve ? 'Solicitação aprovada' : 'Solicitação recusada')
    },
    onError: (error) => {
      // 403/409 deixam a linha obsoleta: refaz a lista para os botões saírem.
      void queryClient.invalidateQueries({ queryKey: queryKeys.grantRequests.all })
      notify.error(
        'Não foi possível concluir a decisão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            // O perfil, o tipo da conta ou os pré-requisitos mudaram depois do
            // pedido: a API recusa a aprovação e nada é gravado.
            ...grantRequestApprovalErrorMessages(error, namedLabelOf),
          },
          byStatus: {
            403: 'Você não pode decidir este pedido.',
            409: 'Este pedido já foi decidido, cancelado ou expirou. Atualize a lista.',
          },
          fallback: 'Tente novamente em instantes.',
        }),
      )
    },
  })

  const cancel = useMutation({
    mutationFn: (id: string) => cancelGrantRequest(id),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.grantRequests.all })
      notify.success('Solicitação cancelada')
    },
    onError: (error) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.grantRequests.all })
      notify.error(
        'Não foi possível cancelar',
        describeApiError(error, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: { 409: 'Este pedido já foi decidido ou expirou. Atualize a lista.' },
          fallback: 'Tente novamente em instantes.',
        }),
      )
    },
  })

  const busy = decide.isPending || cancel.isPending
  const items: GrantRequest[] = requests.data?.items ?? []
  const truncated = (requests.data?.total ?? 0) > items.length

  return (
    <div className="flex flex-col gap-6 px-1 pb-10 animate-in fade-in slide-in-from-bottom-4 duration-500 md:gap-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tighter text-text-base md:text-4xl">
          Solicitações de permissão
        </h1>
        <p className="mt-1 text-sm font-medium text-text-muted md:text-base">
          Pedidos de permissão temporária para usuários da central. A aprovação cria as concessões
          com a mesma validade do pedido.
        </p>
      </div>

      {!canDecide && (
        // Sem a flag, a tela é só acompanhamento: a API reserva
        // `canApproveGrantRequests` (nenhum perfil da central a inclui e só um
        // superadmin Pagana a concede), então quem chega aqui sem ela precisa
        // saber o que pedir, e a quem, em vez de procurar um botão que não existe.
        <div
          role="note"
          className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-700 dark:text-amber-400"
        >
          <Info size={16} className="mt-0.5 shrink-0" />
          <p>
            Sua conta só acompanha e cancela os próprios pedidos. Para aprovar ou recusar, ela
            precisa da permissão “{labelOf('canApproveGrantRequests')}”, que só um superadmin Pagana
            concede, na página do usuário em “Conceder permissão avulsa”.
          </p>
        </div>
      )}

      <div className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-card p-1.5 self-start">
        {[
          { id: '', label: 'Todas' },
          ...GRANT_REQUEST_STATUSES.map((id) => ({ id, label: STATUS_LABEL[id] })),
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatus(tab.id as GrantRequestStatus | '')}
            className={`cursor-pointer whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              status === tab.id ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {truncated && (
        <p role="status" className="text-xs font-bold text-amber-600">
          Mostrando {items.length} de {requests.data?.total} solicitações. Use o filtro de status
          para ver as demais.
        </p>
      )}

      <section className="overflow-hidden rounded-[28px] border border-border bg-card shadow-sm">
        {requests.isError ? (
          <div className="p-10 text-center">
            <ClipboardList className="mx-auto mb-3 text-red-500" size={28} />
            <h2 className="text-sm font-semibold text-text-base">
              Não foi possível carregar as solicitações
            </h2>
            <button
              type="button"
              onClick={() => void requests.refetch()}
              className="mt-4 cursor-pointer text-sm font-semibold text-primary"
            >
              Tentar novamente
            </button>
          </div>
        ) : requests.isPending ? (
          <p className="p-10 text-center text-sm font-bold text-text-muted">Carregando...</p>
        ) : items.length === 0 ? (
          <p className="p-10 text-center text-sm font-bold text-text-muted">
            Nenhuma solicitação encontrada.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {items.map((request) => {
              const isMine = request.requestedBy === user?.id
              const forMe = request.userId === user?.id
              const pending = request.status === 'PENDING'
              return (
                <li
                  key={request.id}
                  className="flex flex-col gap-3 px-6 py-5 md:flex-row md:items-start md:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/usuarios/${request.userId}`}
                        className="truncate text-sm font-bold text-text-base hover:text-primary"
                      >
                        {labels.get(request.userId) ?? 'Usuário'}
                      </Link>
                      <span
                        className={`rounded-lg px-3 py-1 text-[10px] font-semibold uppercase ${STATUS_STYLE[request.status]}`}
                      >
                        {STATUS_LABEL[request.status]}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-text-muted">
                      {request.permissions.map((flag) => labelOf(flag)).join(', ')}
                    </p>
                    <p className="text-xs font-medium text-text-muted">
                      Válido até {formatDateTime(request.expiresAt)} · “{request.justification}”
                    </p>
                    {request.decisionNote && (
                      <p className="text-xs font-medium text-text-muted">
                        Nota da decisão: {request.decisionNote}
                      </p>
                    )}
                  </div>
                  {pending && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {canDecide && !isMine && !forMe && (
                        <input
                          type="text"
                          maxLength={500}
                          value={notes[request.id] ?? ''}
                          onChange={(event) =>
                            setNotes((current) => ({
                              ...current,
                              [request.id]: event.target.value,
                            }))
                          }
                          aria-label={`Nota da decisão para ${labels.get(request.userId) ?? 'usuário'}`}
                          placeholder="Nota (opcional)"
                          className="h-9 w-44 rounded-xl border border-border bg-input px-3 text-xs text-text-base"
                        />
                      )}
                      {canDecide && !isMine && !forMe && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Aprovar solicitação de ${labels.get(request.userId) ?? 'usuário'}`}
                            onClick={() => decide.mutate({ id: request.id, approve: true })}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                          >
                            <Check size={14} /> Aprovar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Recusar solicitação de ${labels.get(request.userId) ?? 'usuário'}`}
                            onClick={() => decide.mutate({ id: request.id, approve: false })}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-page px-3 py-2 text-xs font-semibold text-text-muted hover:border-red-500/40 hover:text-red-600 disabled:opacity-60"
                          >
                            <X size={14} /> Recusar
                          </button>
                        </>
                      )}
                      {isMine && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => cancel.mutate(request.id)}
                          className="cursor-pointer rounded-xl border border-border bg-page px-3 py-2 text-xs font-semibold text-text-muted hover:text-primary disabled:opacity-60"
                        >
                          Cancelar pedido
                        </button>
                      )}
                      {canDecide && (isMine || forMe) && (
                        // Quatro olhos: a API recusa (GRANT_SELF_APPROVAL) quem
                        // pediu e a conta para quem o pedido é.
                        <span className="text-xs font-medium text-text-muted">
                          {isMine
                            ? 'Quem pediu não decide: outro aprovador precisa avaliar.'
                            : 'Pedido para a sua conta: outro aprovador precisa avaliar.'}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
