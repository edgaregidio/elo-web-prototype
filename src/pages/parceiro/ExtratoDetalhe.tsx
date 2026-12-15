import { useQuery } from '@tanstack/react-query'
import { Building2, CalendarCheck, Clock } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { PageHeader } from '../../components/@core/PageHeader'
import { InfoRow } from '../../components/detail/InfoRow'
import { StatusBadge } from '../../components/list/StatusBadge'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { useAuth } from '../../features/auth/context/use-auth'
import { AttachmentLink } from '../../features/partner-area/statements/AttachmentLink'
import { InvoiceUploadCard } from '../../features/partner-area/statements/InvoiceUploadCard'
import { PartnerAccountSection } from '../../features/partner-area/statements/PartnerAccountSection'
import { RejectionReasonCard } from '../../features/partner-area/statements/RejectionReasonCard'
import { StatementTotals } from '../../features/partner-area/statements/StatementTotals'
import { monthLabel, statementTone } from '../../features/partner/statements/statement-view'
import { getStatementDetail } from '../../features/statements/api/statements-api'
import { formatCnpj } from '../../features/statements/monthly-closing'
import { STATEMENT_STATUS_LABELS } from '../../features/statements/types/statement.types'
import { normalizeError } from '../../lib/errors'
import { formatDateTime } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'

const EXTRATOS = '/parceiro/extratos'

/**
 * `/parceiro/extratos/:id` (PP-573): o extrato do mês com os números da API.
 * Falha do detalhe mostra o erro e "Tentar novamente" — nunca cai para o item
 * da lista, que não tem `exceptionsOpenedCount` nem os totais em dinheiro.
 * Motivo da recusa, anexo, envio da NF e conta entram nas histórias seguintes.
 */
export function ExtratoDetalhe() {
  const { id = '' } = useParams<{ id: string }>()
  const { can } = usePermission()
  const { user } = useAuth()
  const establishmentId = user?.establishmentId ?? ''
  const showValues = can('canViewMonthlyHistory')

  const query = useQuery({
    queryKey: queryKeys.statements.detail(id),
    queryFn: () => getStatementDetail(id),
    enabled: id !== '',
  })

  const baseCrumbs = [
    { label: 'Início', to: PARTNER_HOME },
    { label: 'Extratos', to: EXTRATOS },
  ]

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6 px-1 pb-10">
        <PageHeader breadcrumb={[...baseCrumbs, { label: 'Extrato' }]} title="Extrato" />
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando o extrato…
        </p>
      </div>
    )
  }

  // Só sem dados: um refetch que falha (foco, rede) com o detalhe em cache não
  // pode trocar a página nem desmontar o envio da NF em andamento.
  if (!query.data) {
    return (
      <div className="flex flex-col gap-6 px-1 pb-10">
        <PageHeader breadcrumb={[...baseCrumbs, { label: 'Extrato' }]} title="Extrato" />
        <div role="alert" className="p-10 text-center">
          <p className="font-bold text-red-500">Não foi possível carregar o extrato</p>
          <p className="mt-1 text-sm text-text-muted">{normalizeError(query.error).message}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-3 font-semibold text-primary cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    )
  }

  const detail = query.data
  const month = monthLabel(detail.period)

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[...baseCrumbs, { label: month }]}
        title={<span className="capitalize">{month}</span>}
        badges={
          <StatusBadge
            tone={statementTone(detail.status)}
            label={STATEMENT_STATUS_LABELS[detail.status] ?? detail.status}
          />
        }
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {detail.billedTo && (
          <InfoRow
            icon={<Building2 size={18} />}
            label="Faturado para"
            value={`${detail.billedTo.name} · ${formatCnpj(detail.billedTo.cnpj)}`}
          />
        )}
        <InfoRow
          icon={<CalendarCheck size={18} />}
          label="Fechado em"
          value={formatDateTime(detail.closedAt)}
        />
        <InfoRow
          icon={<Clock size={18} />}
          label="Última mudança de estado"
          value={formatDateTime(detail.statusChangedAt)}
        />
      </div>
      <RejectionReasonCard detail={detail} />
      <StatementTotals detail={detail} showValues={showValues} />
      <InvoiceUploadCard key={detail.id} statement={detail} />
      {detail.attachment && (
        <section aria-label="Nota fiscal" className="flex flex-col gap-2">
          <AttachmentLink
            attachment={detail.attachment}
            onRefresh={async () => (await query.refetch()).data?.attachment}
          />
        </section>
      )}
      {establishmentId && (
        <PartnerAccountSection establishmentId={establishmentId} period={detail.period} />
      )}
    </div>
  )
}
