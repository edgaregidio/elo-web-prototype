import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus, RefreshCw, Ticket } from 'lucide-react'
import { VoucherCode } from '../../features/vouchers/components/VoucherCode'
import { notify } from '../../components/@core/CustomToast'
import { StatusBadge } from '../../components/list/StatusBadge'
import { usePermission } from '../../features/auth/hooks/use-permission'
import type { Beneficiary } from '../../features/beneficiaries/types/beneficiary.types'
import { IssueVoucherModal } from '../../features/vouchers/components/IssueVoucherModal'
import { listVouchers } from '../../features/vouchers/api/vouchers-api'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import { VOUCHER_STATUS_BADGE } from '../../features/vouchers/voucher-status-badge'
import { formatDate } from '../../lib/format'
import { queryKeys } from '../../lib/query/query-keys'

const VOUCHERS_QUERY_PARAMS = { sort: '-issuedAt', limit: 10 }

/**
 * Bloco Operacional do Início (PP-98): botão "Emitir voucher" (o mesmo
 * `IssueVoucherModal` de Vouchers/Beneficiários) + os últimos 10 vouchers
 * emitidos, com link para a listagem completa. A lista só aparece com
 * `canReadQrCodeAndCode`, a permissão que GET /vouchers exige (I4); o botão
 * de emitir não repete a checagem — `Home` só renderiza este bloco quando
 * `canIssueDirectly` já é verdadeiro (mesma conta), e duplicá-la aqui só
 * arrisca as duas cópias divergirem se uma mudar sem a outra.
 */
export function OperationsBlock() {
  const { can } = usePermission()
  const [showIssueModal, setShowIssueModal] = useState(false)

  const handleVoucherIssued = (voucher: Voucher, beneficiary: Beneficiary) => {
    notify.success(
      'Voucher emitido com sucesso!',
      `Voucher #${voucher.code || voucher.id.slice(0, 8)} gerado para ${beneficiary.name}.`,
    )
    setShowIssueModal(false)
  }

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Ticket className="text-primary" size={20} />
          <h2 className="font-black text-lg text-text-base uppercase tracking-tighter">
            Operacional
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowIssueModal(true)}
          className="inline-flex items-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-sm font-black text-white transition-colors hover:bg-primary-hover cursor-pointer"
        >
          <Plus size={16} /> Emitir voucher
        </button>
      </header>

      {can('canReadQrCodeAndCode') && <LatestVouchers />}

      {showIssueModal && (
        <IssueVoucherModal
          onClose={() => setShowIssueModal(false)}
          onIssued={handleVoucherIssued}
        />
      )}
    </section>
  )
}

function LatestVouchers() {
  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list(VOUCHERS_QUERY_PARAMS),
    queryFn: () => listVouchers(VOUCHERS_QUERY_PARAMS),
  })

  const vouchers = vouchersQuery.data?.items ?? []

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[10px] font-black uppercase tracking-widest text-text-muted">
          Últimos vouchers
        </h3>
        {/* `status=ALL` (a aba "Todos" de Vouchers): a lista acima tem todos os
            status, e sem ele a listagem abriria em Disponível. */}
        <Link
          to="/vouchers?status=ALL"
          className="text-xs font-black text-primary hover:text-primary-hover"
        >
          Ver todos
        </Link>
      </div>

      {vouchersQuery.isPending && (
        <p role="status" className="text-sm font-bold text-text-muted">
          Carregando vouchers...
        </p>
      )}

      {vouchersQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-red-500">
            Não foi possível carregar os últimos vouchers.
          </span>
          <button
            type="button"
            onClick={() => void vouchersQuery.refetch()}
            className="inline-flex items-center gap-1 text-sm font-black text-primary cursor-pointer"
          >
            <RefreshCw size={14} /> Tentar de novo
          </button>
        </div>
      )}

      {vouchersQuery.isSuccess && vouchers.length === 0 && (
        <p className="text-sm font-bold text-text-muted">Nenhum voucher emitido ainda.</p>
      )}

      {vouchersQuery.isSuccess && vouchers.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-page/60">
                <th className="p-3 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Código
                </th>
                <th className="p-3 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Status
                </th>
                <th className="p-3 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Beneficiário
                </th>
                <th className="p-3 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Emitido em
                </th>
              </tr>
            </thead>
            <tbody>
              {vouchers.map((voucher) => {
                const badge = VOUCHER_STATUS_BADGE[voucher.status] ?? {
                  tone: 'slate' as const,
                  label: voucher.status,
                }
                return (
                  <tr key={voucher.id} className="border-b border-border last:border-none">
                    <td className="p-3 font-mono text-xs font-black text-text-base">
                      {voucher.code ? (
                        <VoucherCode code={voucher.code} copyable={false} />
                      ) : (
                        voucher.id.slice(0, 8)
                      )}
                    </td>
                    <td className="p-3">
                      <StatusBadge tone={badge.tone} label={badge.label} />
                    </td>
                    <td className="p-3 text-xs font-bold text-text-base">
                      {voucher.beneficiary?.name ?? voucher.beneficiaryName ?? '—'}
                    </td>
                    <td className="p-3 text-xs font-medium text-text-muted">
                      {formatDate(voucher.issuedAt)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
