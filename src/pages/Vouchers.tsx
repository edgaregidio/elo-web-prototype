import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Calendar, Check, Copy, FileText, Mail, Search, Ticket, X } from 'lucide-react'
import { notify } from '../components/@core/CustomToast'
import { PaginationControl } from '../components/common/PaginationControl'
import { usePermission } from '../features/auth/hooks/use-permission'
import {
  downloadVoucherPdf,
  listVouchers,
  sendVoucherEmail,
} from '../features/vouchers/api/vouchers-api'
import type { Voucher, VoucherStatus } from '../features/vouchers/types/voucher.types'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'

type FilterStatus = 'ALL' | 'AVAILABLE' | 'CONSUMED' | 'EXPIRED' | 'BLOCKED'

export function Vouchers() {
  const { isPagana, hasPermission } = usePermission()
  const canIssueVouchers = hasPermission('canIssueVouchers')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<FilterStatus>('AVAILABLE')
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null)

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  // Estado do Modal de Envio por E-mail
  const [emailModalVoucher, setEmailModalVoucher] = useState<Voucher | null>(null)
  const [overrideEmail, setOverrideEmail] = useState('')

  useEscapeKey(() => setEmailModalVoucher(null), !!emailModalVoucher)

  const queryParams = useMemo(() => {
    return {
      limit,
      offset: (page - 1) * limit,
      status: selectedStatus === 'ALL' ? undefined : selectedStatus,
      search: searchTerm.trim() || undefined,
    }
  }, [page, limit, selectedStatus, searchTerm])

  const vouchersQuery = useQuery({
    queryKey: queryKeys.vouchers.list(queryParams),
    queryFn: () => listVouchers(queryParams),
  })

  const sendEmailMutation = useMutation({
    mutationFn: sendVoucherEmail,
    onSuccess: (_data, variables) => {
      const codeOrId = emailModalVoucher?.code || variables.voucherId.slice(0, 8)
      notify.success('E-mail enfileirado!', `O voucher ${codeOrId} foi enfileirado para envio.`)
      setEmailModalVoucher(null)
      setOverrideEmail('')
    },
    onError: (err: any) => {
      const msg =
        err?.responseBody?.code === 'BENEFICIARY_HAS_NO_EMAIL'
          ? 'O beneficiário não possui e-mail cadastrado. Informe um e-mail alternativo.'
          : err?.responseBody?.code === 'VOUCHER_NOT_RENDERABLE'
            ? 'Este voucher não está em um status que permite envio (somente ISSUED ou AVAILABLE).'
            : 'Não foi possível enviar o e-mail do voucher.'
      notify.error('Erro no envio', msg)
    },
  })

  const vouchersList = useMemo(() => {
    return vouchersQuery.data?.items ?? []
  }, [vouchersQuery.data])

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
      notify.success(
        'Código copiado!',
        `O voucher ${code} foi copiado para a área de transferência.`,
      )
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
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
            placeholder="Pesquisar por código, benefício, beneficiário ou parceiro..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-10 outline-none focus:border-primary text-sm text-text-base"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('')
                setPage(1)
              }}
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
                onClick={() => {
                  setSelectedStatus(tab.id as FilterStatus)
                  setPage(1)
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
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
          <div>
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
                      'Ações',
                    ].map((label) => (
                      <th
                        key={label}
                        className={`px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted ${
                          label === 'Ações' ? 'text-right' : ''
                        }`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {vouchersList.map((voucher) => {
                    const badge = getStatusBadge(voucher.status)
                    const benefitName = voucher.benefit?.name ?? voucher.benefitName ?? 'Benefício'
                    const beneficiaryName =
                      voucher.beneficiary?.name ?? voucher.beneficiaryName ?? '—'
                    const estName =
                      voucher.establishment?.name ?? voucher.establishmentName ?? 'GAV Central'

                    return (
                      <tr
                        key={voucher.id}
                        className="hover:bg-primary/5 transition-colors cursor-pointer"
                      >
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                              <Ticket size={18} />
                            </div>
                            <div className="flex items-center gap-2 font-mono font-black text-text-base">
                              <span>{voucher.code || voucher.id.slice(0, 8)}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleCopyCode(voucher.id, voucher.code || voucher.id.slice(0, 8))
                                }}
                                className="p-1 hover:bg-input rounded-lg transition-colors text-text-muted hover:text-text-base cursor-pointer ml-1"
                                title="Copiar código"
                              >
                                {copiedCodeId === voucher.id ? (
                                  <Check size={14} className="text-green-500" />
                                ) : (
                                  <Copy size={14} />
                                )}
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-5 text-sm font-bold text-text-base">
                          <span className="truncate">{benefitName}</span>
                        </td>

                        <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                          <span className="truncate">{beneficiaryName}</span>
                        </td>

                        <td className="px-6 py-5 text-sm font-bold text-text-base">
                          <span className="truncate">{estName}</span>
                        </td>

                        <td className="px-6 py-5 text-xs text-text-muted font-medium">
                          {voucher.status === 'VALIDATED' || voucher.status === 'CONSUMED' ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5">
                                <Calendar size={13} className="shrink-0 text-text-muted" />
                                <span>Emitido: {formatDateTime(voucher.issuedAt)}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-green-600 font-bold">
                                <Calendar size={13} className="shrink-0" />
                                <span>Utilizado: {formatDateTime(voucher.validatedAt)}</span>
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

                        <td className="px-6 py-5 text-right">
                          <div className="inline-flex items-center gap-2">
                            {isPagana && (
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation()
                                  try {
                                    await downloadVoucherPdf(
                                      voucher.id,
                                      `voucher-${voucher.code || voucher.id.slice(0, 8)}.pdf`,
                                    )
                                    notify.success('Download concluído', 'PDF gerado com sucesso.')
                                  } catch (err: any) {
                                    notify.error(
                                      'Erro no PDF',
                                      err?.message || 'Falha ao baixar o PDF.',
                                    )
                                  }
                                }}
                                disabled={
                                  voucher.status !== 'ISSUED' && voucher.status !== 'AVAILABLE'
                                }
                                title={
                                  voucher.status === 'ISSUED' || voucher.status === 'AVAILABLE'
                                    ? 'Baixar ticket em PDF (Pagana)'
                                    : 'PDF disponível somente para status emitido/disponível'
                                }
                                className={`rounded-xl border p-2 transition-colors cursor-pointer ${
                                  voucher.status === 'ISSUED' || voucher.status === 'AVAILABLE'
                                    ? 'border-border text-text-muted hover:border-primary hover:text-primary'
                                    : 'border-border/40 text-text-muted/40 cursor-not-allowed'
                                }`}
                              >
                                <FileText size={18} />
                              </button>
                            )}

                            {canIssueVouchers && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setEmailModalVoucher(voucher)
                                  setOverrideEmail('')
                                }}
                                disabled={
                                  voucher.status !== 'ISSUED' && voucher.status !== 'AVAILABLE'
                                }
                                title={
                                  voucher.status === 'ISSUED' || voucher.status === 'AVAILABLE'
                                    ? 'Enviar ticket do voucher por e-mail'
                                    : 'Apenas vouchers disponíveis/emitidos podem ser enviados'
                                }
                                className={`rounded-xl border p-2 transition-colors cursor-pointer ${
                                  voucher.status === 'ISSUED' || voucher.status === 'AVAILABLE'
                                    ? 'border-border text-text-muted hover:border-primary hover:text-primary'
                                    : 'border-border/40 text-text-muted/40 cursor-not-allowed'
                                }`}
                              >
                                <Mail size={18} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {vouchersList.length === 0 && (
                <p className="p-10 text-center text-sm font-bold text-text-muted">
                  Nenhum voucher encontrado.
                </p>
              )}
            </div>

            <PaginationControl
              total={vouchersQuery.data?.total ?? 0}
              page={page}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={(newLimit) => {
                setLimit(newLimit)
                setPage(1)
              }}
            />
          </div>
        )}
      </div>

      {/* Modal de Confirmação/Envio por E-mail */}
      {emailModalVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (sendEmailMutation.isPending) return
              const trimmedEmail = overrideEmail.trim()
              const targetEmail = (trimmedEmail || emailModalVoucher.beneficiary?.email || '').trim()

              if (!targetEmail) {
                notify.error(
                  'E-mail não cadastrado',
                  'O beneficiário não possui e-mail cadastrado. Informe um e-mail alternativo.',
                )
                return
              }

              const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
              if (!emailRegex.test(targetEmail)) {
                notify.error('E-mail inválido', 'Por favor, insira um endereço de e-mail válido.')
                return
              }

              sendEmailMutation.mutate({
                voucherId: emailModalVoucher.id,
                email: targetEmail,
              })
            }}
            className="w-full max-w-md bg-card border border-border rounded-3xl p-6 shadow-2xl space-y-5 animate-in zoom-in-95"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                  <Mail size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-text-base">Enviar Voucher por E-mail</h3>
                  <p className="text-xs text-text-muted font-medium">
                    Código:{' '}
                    <span className="font-mono font-bold text-primary">
                      {emailModalVoucher.code}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalVoucher(null)}
                className="p-2 text-text-muted hover:text-text-base rounded-xl hover:bg-input transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider">
                  Beneficiário
                </label>
                <p className="text-sm font-bold text-text-base">
                  {emailModalVoucher.beneficiary?.name ?? emailModalVoucher.beneficiaryName ?? '—'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-muted mb-1 uppercase tracking-wider">
                  E-mail alternativo (opcional)
                </label>
                <input
                  type="email"
                  value={overrideEmail}
                  onChange={(e) => setOverrideEmail(e.target.value)}
                  placeholder="Deixe em branco para usar o e-mail cadastrado"
                  className="w-full bg-input border border-border rounded-xl py-3 px-4 outline-none focus:border-primary text-sm text-text-base placeholder:text-text-muted/40"
                />
                <p className="text-[11px] text-text-muted mt-1">
                  Se informado, o ticket será enviado temporariamente para este endereço.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEmailModalVoucher(null)}
                className="px-5 py-2.5 rounded-xl border border-border text-sm font-bold text-text-muted hover:bg-input transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sendEmailMutation.isPending}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-black transition-colors flex items-center gap-2 cursor-pointer shadow-lg shadow-primary/20"
              >
                {sendEmailMutation.isPending ? 'Enviando...' : 'Confirmar Envio'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
