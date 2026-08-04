import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, Calendar, Check, Copy, DollarSign, Gift, Search, Ticket, User, X } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { listEstablishments } from '../features/establishments/api/establishments-api'
import { listVouchers } from '../features/vouchers/api/vouchers-api'
import type { VoucherStatus } from '../features/vouchers/types/voucher.types'
import { queryKeys } from '../lib/query/query-keys'

type FilterStatus = 'ALL' | 'AVAILABLE' | 'CONSUMED' | 'EXPIRED' | 'BLOCKED'

export function Vouchers() {
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<FilterStatus>('ALL')
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null)

  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list(),
    queryFn: () => listVouchers(),
  })

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: listEstablishments,
  })

  const establishmentNameById = useMemo(() => {
    if (!establishmentsQuery.data) return {}
    return Object.fromEntries(establishmentsQuery.data.map((est) => [est.id, est.name]))
  }, [establishmentsQuery.data])

  const filteredVouchers = useMemo(() => {
    if (!vouchersQuery.data) return []
    return vouchersQuery.data.filter((voucher) => {
      // Filtro por status
      if (
        selectedStatus === 'AVAILABLE' &&
        voucher.status !== 'ISSUED' &&
        voucher.status !== 'AVAILABLE'
      ) {
        return false
      }
      if (
        selectedStatus === 'CONSUMED' &&
        voucher.status !== 'VALIDATED' &&
        voucher.status !== 'CONSUMED'
      ) {
        return false
      }
      if (selectedStatus === 'EXPIRED' && voucher.status !== 'EXPIRED') {
        return false
      }
      if (
        selectedStatus === 'BLOCKED' &&
        voucher.status !== 'CANCELLED' &&
        voucher.status !== 'BLOCKED'
      ) {
        return false
      }

      // Filtro por busca de texto
      if (!searchTerm.trim()) return true
      const term = searchTerm.toLowerCase()
      const codeMatch = voucher.code.toLowerCase().includes(term)
      const benefitMatch = voucher.benefitName?.toLowerCase().includes(term) ?? false
      const beneficiaryMatch = voucher.beneficiaryName?.toLowerCase().includes(term) ?? false
      const estName = voucher.establishmentId
        ? (establishmentNameById[voucher.establishmentId] ?? '')
        : ''
      const estMatch =
        estName.toLowerCase().includes(term) ||
        (voucher.establishmentName?.toLowerCase().includes(term) ?? false)

      return codeMatch || benefitMatch || beneficiaryMatch || estMatch
    })
  }, [vouchersQuery.data, selectedStatus, searchTerm, establishmentNameById])

  const formatCurrency = (cents: number) => {
    return (cents / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    })
  }

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—'
    return new Date(isoString).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  }

  const formatDateTime = (isoString?: string | null) => {
    if (!isoString) return '—'
    const date = new Date(isoString)
    const dateStr = date.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    const timeStr = date.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })
    return `${dateStr} - ${timeStr}`
  }

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCodeId(id)
      notify.success('Código copiado!', `O voucher ${code} foi copiado para a área de transferência.`)
      setTimeout(() => setCopiedCodeId(null), 2000)
    } catch {
      notify.error('Erro ao copiar', 'Não foi possível copiar o código do voucher.')
    }
  }

  const getStatusBadge = (status: VoucherStatus) => {
    switch (status) {
      case 'AVAILABLE':
      case 'ISSUED':
        return {
          label: 'Disponível',
          className: 'bg-green-500/10 text-green-600 border-green-500/20',
        }
      case 'VALIDATED':
      case 'CONSUMED':
        return {
          label: 'Consumido',
          className: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
        }
      case 'EXPIRED':
        return {
          label: 'Expirado',
          className: 'bg-red-500/10 text-red-600 border-red-500/20',
        }
      case 'CANCELLED':
      case 'BLOCKED':
        return {
          label: 'Bloqueado',
          className: 'bg-red-500/10 text-red-600 border-red-500/20',
        }
      default:
        return {
          label: status,
          className: 'bg-slate-500/10 text-slate-600 border-slate-500/20',
        }
    }
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Vouchers
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Acompanhe e consulte a listagem de vouchers emitidos na GAV Resorts.
          </p>
        </div>
      </div>

      {/* Barra de Pesquisa e Filtros */}
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar por código, benefício, beneficiário ou parceiro..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-10 outline-none focus:border-primary text-sm text-text-base"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-base cursor-pointer"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Status Filter Buttons */}
        <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
          {[
            { id: 'ALL', label: 'Todos' },
            { id: 'AVAILABLE', label: 'Disponíveis' },
            { id: 'CONSUMED', label: 'Consumidos' },
            { id: 'EXPIRED', label: 'Expirados' },
            { id: 'BLOCKED', label: 'Bloqueados' },
          ].map((tab) => {
            const isActive = selectedStatus === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedStatus(tab.id as FilterStatus)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-primary text-white'
                    : 'text-text-muted hover:bg-primary/10'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tabela de Vouchers */}
      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {vouchersQuery.isPending && (
          <p className="p-10 text-center text-sm font-bold text-text-muted">
            Carregando vouchers...
          </p>
        )}
        {vouchersQuery.isError && (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">
              Não foi possível carregar a lista de vouchers.
            </p>
            <button
              type="button"
              onClick={() => void vouchersQuery.refetch()}
              className="mt-3 text-sm font-black text-primary cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        )}
        {vouchersQuery.isSuccess && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left">
              <thead className="bg-page/60 border-b border-border">
                <tr>
                  {[
                    'Código',
                    'Benefício',
                    'Beneficiário',
                    'Estabelecimento',
                    'Datas',
                    'Status',
                  ].map((label) => (
                    <th
                      key={label}
                      className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredVouchers.map((voucher) => {
                  const badge = getStatusBadge(voucher.status)
                  const estName =
                    voucher.establishmentName ??
                    (voucher.establishmentId
                      ? (establishmentNameById[voucher.establishmentId] ?? voucher.establishmentId)
                      : 'GAV Central')

                  return (
                    <tr key={voucher.id} className="hover:bg-primary/5 transition-colors">
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleCopyCode(voucher.id, voucher.code)}
                            title="Copiar código do voucher"
                            className={`size-9 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                              copiedCodeId === voucher.id
                                ? 'bg-green-500/20 text-green-600 scale-105'
                                : 'bg-primary/10 text-primary hover:bg-primary/20 hover:scale-105 active:scale-95'
                            }`}
                          >
                            {copiedCodeId === voucher.id ? <Check size={18} /> : <Copy size={18} />}
                          </button>
                          <span className="font-mono font-black text-sm text-text-base tracking-wider uppercase">
                            {voucher.code}
                          </span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-bold text-text-base truncate max-w-[200px]">
                            {voucher.benefitName ?? voucher.benefitId}
                          </span>
                          <span className="text-xs font-semibold text-green-600">
                            {formatCurrency(voucher.valueSnapshotCents)}
                          </span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        <span className="truncate max-w-[180px]">
                          {voucher.beneficiaryName ?? voucher.beneficiaryId}
                        </span>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        <span className="truncate max-w-[180px]">{estName}</span>
                      </td>

                      <td className="px-6 py-5 text-xs font-semibold text-text-muted">
                        {voucher.status === 'CONSUMED' || voucher.status === 'VALIDATED' ? (
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5 text-text-muted/80">
                              <Calendar size={13} className="shrink-0 text-text-muted" />
                              <span>Emitido: {formatDateTime(voucher.issuedAt)}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-amber-600 font-bold">
                              <Calendar size={13} className="shrink-0" />
                              <span>
                                Consumido: {formatDateTime(voucher.consumedAt || voucher.validatedAt)}
                              </span>
                            </div>
                          </div>
                        ) : voucher.status === 'EXPIRED' ? (
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5 text-text-muted/80">
                              <Calendar size={13} className="shrink-0 text-text-muted" />
                              <span>Emitido: {formatDateTime(voucher.issuedAt)}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-red-600 font-bold">
                              <Calendar size={13} className="shrink-0" />
                              <span>Expirado: {formatDate(voucher.expiresAt)}</span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5">
                              <Calendar size={13} className="shrink-0 text-text-muted" />
                              <span>Emitido: {formatDateTime(voucher.issuedAt)}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-text-muted/80">
                              <Calendar size={13} className="shrink-0 text-amber-500" />
                              <span>Expira: {formatDate(voucher.expiresAt)}</span>
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="px-6 py-5">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-black border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filteredVouchers.length === 0 && (
              <p className="p-10 text-center text-sm font-bold text-text-muted">
                Nenhum voucher encontrado.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
