import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FileWarning } from 'lucide-react'
import { notify } from '../../components/@core/CustomToast'
import { StatusBadge } from '../../components/list/StatusBadge'
import { AuditTimeline } from '../../features/audit/AuditTimeline'
import { invalidateAuditSoon } from '../../features/audit/invalidate-audit'
import { Can } from '../../features/auth/components/Can'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { exceptionAttachmentAvailability } from '../../features/exceptions/attachment-availability'
import { AdjudicateExceptionForm } from '../../features/exceptions/components/AdjudicateExceptionForm'
import {
  adjudicateException,
  getException,
  type AdjudicateExceptionInput,
  type ExceptionDetail,
  type ExceptionStatus,
} from '../../features/exceptions/api/exceptions-api'
import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import { formatCentsBRL, formatDateTime } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'

const STATUS_LABEL: Record<ExceptionStatus, string> = {
  OPEN: 'Aberta',
  APPROVED: 'Aprovada',
  SETTLED_PARTIAL: 'Parcial',
  REJECTED: 'Rejeitada',
}

const STATUS_TONE: Record<ExceptionStatus, 'amber' | 'green' | 'red' | 'slate'> = {
  OPEN: 'amber',
  APPROVED: 'green',
  SETTLED_PARTIAL: 'green',
  REJECTED: 'red',
}

const CARD_CLASS = 'rounded-[28px] border border-border bg-card/40 shadow-sm'

/**
 * `/excecoes/:id` (PP-108). O 409 de veredito duplicado (`EXCEPTION_ALREADY_ADJUDICATED`)
 * não é tratado só com um toast: refaz a leitura e mostra inline quem
 * decidiu e quando, porque é exatamente o dado que explica a recusa
 * (ticket: "mostra quem decidiu e não altera nada").
 */
export function ExceptionDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canAdjudicate = hasPermission('canAdjudicateExceptions')
  const [showForm, setShowForm] = useState(false)
  const [staleNotice, setStaleNotice] = useState(false)

  const detailQuery = useQuery({
    queryKey: queryKeys.exceptions.detail(id),
    queryFn: () => getException(id),
    enabled: Boolean(id),
  })
  const exception = detailQuery.data

  const adjudicateMutation = useMutation({
    mutationFn: (input: AdjudicateExceptionInput) => adjudicateException(id, input),
    // O onError abaixo já trata tudo (aviso inline no 409, toast no resto).
    meta: { skipGlobalErrorToast: true },
    onSuccess: (updated) => {
      // O veredito entra no cache já: até a releitura voltar, a página não
      // pode mostrar a exceção como aberta (e o "Adjudicar" de novo).
      // A resposta do PATCH não traz as evidências; ficam as do cache.
      queryClient.setQueryData<ExceptionDetail>(queryKeys.exceptions.detail(id), (current) =>
        current ? { ...current, ...updated, attachments: current.attachments } : current,
      )
      setShowForm(false)
      setStaleNotice(false)
      notify.success('Exceção adjudicada')
      void queryClient.invalidateQueries({ queryKey: queryKeys.exceptions.all })
      invalidateAuditSoon(queryClient)
    },
    onError: async (err) => {
      const isAlreadyAdjudicated =
        err instanceof ApiError && err.code === 'EXCEPTION_ALREADY_ADJUDICATED'
      if (isAlreadyAdjudicated) {
        setShowForm(false)
        setStaleNotice(true)
        // Outra pessoa decidiu: a fila e o contador do menu também mudaram.
        await queryClient.invalidateQueries({ queryKey: queryKeys.exceptions.all })
        return
      }
      const description = describeApiError(err, {
        byCode: { ...COMMON_API_ERROR_MESSAGES },
        fallback: 'Não foi possível registrar o veredito.',
      })
      notify.error('Erro ao adjudicar', description)
    },
  })

  if (detailQuery.isPending) {
    return (
      <div className={`${CARD_CLASS} p-10`}>
        <div className="h-6 w-1/3 rounded-lg bg-border/60 animate-pulse" />
      </div>
    )
  }

  // Erro só sem dado: uma releitura de fundo que falha não apaga a exceção.
  if (!exception) {
    return (
      <div className={`${CARD_CLASS} p-10 text-center`}>
        <p className="text-sm font-bold text-red-500">Não foi possível carregar a exceção.</p>
        <button
          type="button"
          onClick={() => void detailQuery.refetch()}
          className="mt-3 text-sm font-semibold text-primary cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Exceção · {exception.protocolCode}
          </p>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tighter text-text-base">
            {exception.establishment.name}
          </h1>
          <div className="mt-2 flex items-center gap-3">
            <StatusBadge
              tone={STATUS_TONE[exception.status]}
              label={STATUS_LABEL[exception.status]}
            />
            {exception.offline && (
              <span className="text-xs font-bold text-amber-600">Registrada offline</span>
            )}
          </div>
        </div>

        {canAdjudicate && exception.status === 'OPEN' && !showForm && !staleNotice && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors cursor-pointer"
          >
            Adjudicar
          </button>
        )}
      </div>

      {staleNotice && !exception.decision && (
        // A releitura ainda não voltou (ou falhou): a recusa não pode sumir.
        <p
          role="alert"
          className="flex gap-2 rounded-2xl border border-amber-400/60 bg-amber-400/10 p-4 text-sm font-bold text-text-base"
        >
          <FileWarning size={18} className="shrink-0 text-amber-500" aria-hidden="true" />
          Esta exceção já foi decidida por outra pessoa. Nada foi alterado. Recarregue para ver o
          veredito.
        </p>
      )}
      {staleNotice && exception.decision && (
        <p
          role="alert"
          className="flex gap-2 rounded-2xl border border-amber-400/60 bg-amber-400/10 p-4 text-sm font-bold text-text-base"
        >
          <FileWarning size={18} className="shrink-0 text-amber-500" aria-hidden="true" />
          Esta exceção já foi decidida por {exception.adjudicatedByUser?.name ?? 'alguém'} em{' '}
          {exception.adjudicatedAt ? formatDateTime(exception.adjudicatedAt) : '—'}. Nada foi
          alterado.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className={`${CARD_CLASS} p-6 lg:col-span-2 flex flex-col gap-4`}>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-text-muted">
            A ocorrência
          </h2>
          <p className="text-sm text-text-base">{exception.note}</p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Valor reclamado
              </p>
              <p className="text-xl font-semibold text-text-base">
                {formatCentsBRL(exception.valueClaimedCents)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Aberta por
              </p>
              <p className="text-sm font-bold text-text-base">
                {exception.openedByUser?.name ?? 'Usuário desconhecido'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Aberta em
              </p>
              <p className="text-sm font-bold text-text-base">
                {formatDateTime(exception.openedAt)}
              </p>
            </div>
            {exception.supersedesExceptionId && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Corrige
                </p>
                <Link
                  to={`/excecoes/${exception.supersedesExceptionId}`}
                  className="text-sm font-bold text-primary hover:underline"
                >
                  Ver exceção original
                </Link>
              </div>
            )}
          </div>

          {exception.decision && (
            <div className="rounded-2xl border border-border/60 bg-page/50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Veredito
              </p>
              <p className="text-sm font-bold text-text-base">
                {exception.decision === 'REJECTED'
                  ? `Rejeitada — ${exception.reason ?? 'sem motivo registrado'}`
                  : `${exception.decision === 'SETTLED_PARTIAL' ? 'Parcial' : 'Aprovada integralmente'} — ${formatCentsBRL(exception.valueSettledCents ?? 0)}`}
              </p>
              {/* No parcial o motivo é obrigatório (AC5): tem de aparecer aqui. */}
              {exception.decision === 'SETTLED_PARTIAL' && exception.reason && (
                <p className="text-sm font-medium text-text-base">Motivo: {exception.reason}</p>
              )}
              <p className="text-xs text-text-muted font-medium">
                por {exception.adjudicatedByUser?.name ?? 'Usuário desconhecido'} em{' '}
                {exception.adjudicatedAt ? formatDateTime(exception.adjudicatedAt) : '—'}
              </p>
            </div>
          )}

          {showForm && (
            <AdjudicateExceptionForm
              valueClaimedCents={exception.valueClaimedCents}
              submitting={adjudicateMutation.isPending}
              onCancel={() => setShowForm(false)}
              onConfirm={(input) => adjudicateMutation.mutate(input)}
            />
          )}
        </div>

        <div className={`${CARD_CLASS} p-6`}>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-text-muted">
            Evidências
          </h2>
          {exception.attachments.length === 0 ? (
            <p className="text-sm font-medium text-text-muted">Nenhuma evidência declarada.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {exception.attachments.map((attachment) => (
                <div key={attachment.key} className="rounded-2xl border border-border/60 p-3">
                  {exceptionAttachmentAvailability(attachment) === 'PRESENT' &&
                  attachment.viewUrl ? (
                    <a
                      href={attachment.viewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-sm font-bold text-primary hover:underline"
                    >
                      <img
                        src={attachment.viewUrl}
                        alt="Evidência da ocorrência"
                        loading="lazy"
                        className="mb-2 max-h-40 w-full rounded-xl object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none'
                        }}
                      />
                      Abrir evidência
                    </a>
                  ) : exceptionAttachmentAvailability(attachment) !== 'ABSENT' ? (
                    // UNAVAILABLE, ou PRESENT sem link assinado: o arquivo existe ou
                    // pode existir — nunca "não encontrado" numa decisão irreversível (PP-62).
                    <p className="text-sm font-bold text-amber-600">
                      Não foi possível consultar o arquivo agora. Recarregue a página antes de
                      decidir.
                    </p>
                  ) : (
                    <p className="text-sm font-bold text-text-muted">Arquivo não encontrado</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* `GET /audit` exige canViewAudit; parceiro e operador abrem esta
          página só com as flags de exceção (PP-108 AC8). */}
      <Can requirement="canViewAudit">
        <div className={`${CARD_CLASS} p-6`}>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-text-muted">
            Histórico
          </h2>
          <AuditTimeline entity="Exception" entityId={exception.id} />
        </div>
      </Can>

      <button
        type="button"
        onClick={() => navigate('/excecoes')}
        className="self-start text-sm font-semibold text-primary cursor-pointer"
      >
        Voltar para a fila
      </button>
    </div>
  )
}
