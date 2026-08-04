import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  AlertCircle,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  FileText,
  Gift,
  MapPin,
  Pencil,
  X,
} from 'lucide-react'
import { MOCK_PARTNERS } from '../mocks/partnersMock'
import { getEstablishment } from '../features/establishments/api/establishments-api'
import {
  deactivateEstablishment,
  updateEstablishment,
} from '../features/establishments/api/establishments-api'
import type { UpdateEstablishmentInput } from '../features/establishments/types/establishment.types'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

import { listStatements, transitionStatement } from '../features/statements/api/statements-api'
import type { StatementStatus } from '../features/statements/types/statement.types'

const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

type MonthlyStatement = {
  id?: string
  month: string
  consumedGifts: number
  invoiceAmount: number
  invoiceCode: string
  status?: StatementStatus
}

export function PartnerDetails() {
  const { partnerId = '' } = useParams<{ partnerId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [isEditing, setIsEditing] = useState(false)
  const [showStatusModal, setShowStatusModal] = useState(false)
  const [establishmentDraft, setEstablishmentDraft] = useState<UpdateEstablishmentInput>({})
  const establishmentQuery = useQuery({
    queryKey: queryKeys.establishments.detail(partnerId),
    queryFn: () => getEstablishment(partnerId),
    enabled: Boolean(partnerId),
  })
  const mockPartner = useMemo(() => {
    const hash = [...partnerId].reduce((total, character) => total + character.charCodeAt(0), 0)
    return MOCK_PARTNERS[hash % MOCK_PARTNERS.length]
  }, [partnerId])
  const partner = useMemo(() => {
    if (!mockPartner || !establishmentQuery.data) return undefined
    return {
      ...mockPartner,
      name: establishmentQuery.data.name,
      city: establishmentQuery.data.city,
      status: establishmentQuery.data.active ? ('Ativo' as const) : ('Inativo' as const),
    }
  }, [establishmentQuery.data, mockPartner])
  const [paidInvoices, setPaidInvoices] = useState<string[]>([])
  const [invoiceToConfirm, setInvoiceToConfirm] = useState<MonthlyStatement | null>(null)

  const updateMutation = useMutation({
    mutationFn: (input: UpdateEstablishmentInput) => updateEstablishment(partnerId, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.establishments.detail(partnerId), updated)
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.list() })
      setEstablishmentDraft({})
      setIsEditing(false)
      notify.success('Parceiro atualizado')
    },
    onError: () => notify.error('Falha ao atualizar parceiro'),
  })

  const statusMutation = useMutation({
    mutationFn: (isCurrentlyActive: boolean) =>
      isCurrentlyActive
        ? deactivateEstablishment(partnerId)
        : updateEstablishment(partnerId, { active: true }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      notify.success(updated.active ? 'Parceiro ativado' : 'Parceiro desativado')
      navigate('/partners', { replace: true })
    },
    onError: () => notify.error('Falha ao alterar status do parceiro'),
  })

  const statementsQuery = useQuery({
    queryKey: queryKeys.statements.list({ establishment: partnerId }),
    queryFn: () => listStatements({ establishment: partnerId }),
    enabled: Boolean(partnerId),
  })

  const markPaidMutation = useMutation({
    mutationFn: (statementId: string) => transitionStatement(statementId, { action: 'MARK_PAID' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.statements.all })
      setInvoiceToConfirm(null)
      notify.success('Fatura marcada como paga')
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        notify.error('Transição inválida', err.message)
      } else {
        notify.error('Erro ao atualizar status da fatura')
      }
    },
  })

  const monthlyStatements = useMemo<MonthlyStatement[]>(() => {
    if (!statementsQuery.data) return []

    return statementsQuery.data.map((stmt) => {
      const [year, monthNum] = stmt.period.split('-')
      const monthIndex = parseInt(monthNum, 10) - 1
      const monthName = months[monthIndex] ?? stmt.period

      return {
        id: stmt.id,
        month: monthName,
        consumedGifts: stmt.consumedCount,
        invoiceAmount: stmt.totalDueCents / 100,
        invoiceCode: `FAT-${stmt.period}`,
        status: stmt.status,
      }
    })
  }, [statementsQuery.data])

  if (establishmentQuery.isPending) {
    return <p className="p-10 text-center font-bold text-text-muted">Carregando parceiro...</p>
  }

  if (establishmentQuery.error instanceof ApiError && establishmentQuery.error.status === 404) {
    return <Navigate to="/partners" replace />
  }

  if (establishmentQuery.isError || !establishmentQuery.data || !partner) {
    return (
      <div className="p-10 text-center">
        <p className="font-bold text-red-500">Não foi possível carregar o parceiro.</p>
        <button
          onClick={() => void establishmentQuery.refetch()}
          className="mt-3 font-black text-primary"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  const establishment = establishmentQuery.data
  const normalizedDraft = {
    name: (establishmentDraft.name ?? establishment.name).trim(),
    document: (establishmentDraft.document ?? establishment.document).trim(),
    city: (establishmentDraft.city ?? establishment.city).trim(),
    segment: (establishmentDraft.segment ?? establishment.segment).trim(),
    pixKey: (establishmentDraft.pixKey ?? establishment.pixKey ?? '').trim(),
  }
  const hasEstablishmentChanges =
    normalizedDraft.name !== establishment.name ||
    normalizedDraft.document !== establishment.document ||
    normalizedDraft.city !== establishment.city ||
    normalizedDraft.segment !== establishment.segment ||
    normalizedDraft.pixKey !== (establishment.pixKey ?? '')

  const saveEstablishment = () => {
    updateMutation.mutate({
      ...normalizedDraft,
      pixKey: normalizedDraft.pixKey || undefined,
    })
  }

  const totalUsed = monthlyStatements.reduce((acc, item) => acc + item.consumedGifts, 0)
  const totalRevenue = monthlyStatements.reduce((acc, item) => acc + item.invoiceAmount, 0)
  const selectedInvoiceIsPaid = invoiceToConfirm
    ? invoiceToConfirm.status === 'PAID' || paidInvoices.includes(invoiceToConfirm.invoiceCode)
    : false

  const handleConfirmPayment = () => {
    if (!invoiceToConfirm) return

    if (invoiceToConfirm.id && !invoiceToConfirm.id.startsWith('mock-')) {
      markPaidMutation.mutate(invoiceToConfirm.id)
    } else {
      setPaidInvoices((current) => {
        if (current.includes(invoiceToConfirm.invoiceCode)) return current
        return [...current, invoiceToConfirm.invoiceCode]
      })
      setInvoiceToConfirm(null)
    }
  }

  const stats = [
    {
      label: 'Brindes utilizados',
      value: totalUsed.toLocaleString('pt-BR'),
      icon: <CheckCircle2 size={20} />,
      color: partner.color,
    },
    {
      label: 'Valor total',
      value: totalRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
      icon: <Gift size={20} />,
      color: 'bg-primary',
    },
  ]

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col gap-6">
        <Link
          to="/partners"
          className="inline-flex w-fit items-center gap-2 text-xs font-black uppercase tracking-widest text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para parceiros
        </Link>

        <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[36px] p-5 md:p-8 shadow-sm overflow-hidden relative">
          <div className="absolute -right-20 -top-24 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 md:gap-5 min-w-0">
              <div
                className={`w-16 h-16 md:w-20 md:h-20 aspect-square shrink-0 ${partner.color} rounded-[24px] flex items-center justify-center text-white shadow-xl`}
              >
                <Building2 className="w-8 h-8 md:w-10 md:h-10" />
              </div>

              <div className="min-w-0 text-left">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                      partner.status === 'Ativo'
                        ? 'bg-green-500/10 text-green-500'
                        : 'bg-red-500/10 text-red-500'
                    }`}
                  >
                    {partner.status}
                  </span>
                </div>

                <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base leading-none">
                  {partner.name}
                </h1>
                <p className="text-sm md:text-base text-text-muted font-medium mt-3 max-w-3xl leading-relaxed">
                  Este painel consolida os brindes consumidos no estabelecimento e as faturas
                  mensais que a GAV Resorts precisa repassar ao parceiro.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:min-w-[280px]">
              <div className="rounded-2xl bg-page/50 border border-border/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Cidade
                </p>
                <p className="mt-2 text-sm font-black text-text-base truncate">{partner.city}</p>
              </div>
              <div className="rounded-2xl bg-page/50 border border-border/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Brindes
                </p>
                <p className="mt-2 text-sm font-black text-primary truncate">
                  {partner.giftsCount}
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-card/40 backdrop-blur-xl p-5 md:p-6 rounded-[28px] border border-border shadow-sm hover:border-primary/40 transition-all"
          >
            <div
              className={`w-11 h-11 ${stat.color} rounded-2xl flex items-center justify-center text-white shadow-lg mb-5`}
            >
              {stat.icon}
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              {stat.label}
            </p>
            <h3 className="text-2xl md:text-3xl font-black tracking-tighter text-text-base mt-2">
              {stat.value}
            </h3>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-1 flex flex-col gap-6">
          <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-black tracking-tighter text-text-base">
                  Detalhes do empreendimento
                </h2>
                <p className="text-xs text-text-muted font-medium mt-1">
                  Informações cadastrais do parceiro.
                </p>
              </div>
              {!isEditing && (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-black text-primary hover:border-primary"
                >
                  <Pencil size={14} /> Editar
                </button>
              )}
            </div>

            <div className="mt-6 space-y-3">
              {isEditing ? (
                <>
                  {(
                    [
                      ['name', 'Nome'],
                      ['document', 'CNPJ'],
                      ['city', 'Cidade'],
                      ['segment', 'Segmento'],
                      ['pixKey', 'Chave Pix'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="block">
                      <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                        {label}
                      </span>
                      <input
                        required={field !== 'pixKey'}
                        value={String(establishmentDraft[field] ?? establishment[field] ?? '')}
                        onChange={(event) =>
                          setEstablishmentDraft((current) => ({
                            ...current,
                            [field]: event.target.value,
                          }))
                        }
                        className="mt-2 w-full rounded-xl border border-border bg-page px-4 py-3 text-sm font-bold text-text-base outline-none focus:border-primary"
                      />
                    </label>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEstablishmentDraft({})
                        setIsEditing(false)
                      }}
                      className="flex-1 rounded-xl border border-border px-3 py-2 text-xs font-black text-text-base"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={saveEstablishment}
                      disabled={updateMutation.isPending || !hasEstablishmentChanges}
                      className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {updateMutation.isPending ? 'Salvando...' : 'Salvar'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <InfoRow
                    icon={<Building2 size={16} />}
                    label="CNPJ"
                    value={establishment.document}
                  />
                  <InfoRow
                    icon={<Building2 size={16} />}
                    label="Segmento"
                    value={establishment.segment}
                  />
                  <InfoRow
                    icon={<MapPin size={16} />}
                    label="Localização"
                    value={`${partner.city}, Brasil`}
                  />
                  <InfoRow
                    icon={<Building2 size={16} />}
                    label="Chave Pix"
                    value={establishment.pixKey ?? 'Não informada'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowStatusModal(true)}
                    className={`w-full rounded-xl border px-4 py-3 text-xs font-black uppercase ${establishment.active ? 'border-red-500/30 text-red-500 hover:bg-red-500/5' : 'border-green-500/30 text-green-500 hover:bg-green-500/5'}`}
                  >
                    {establishment.active ? 'Desativar' : 'Ativar'} empreendimento
                  </button>
                </>
              )}
            </div>
          </div>

          {/* <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
            <h2 className="text-lg font-black tracking-tighter text-text-base">Prazo da fatura</h2>
            <p className="text-xs text-text-muted font-medium mt-1">Informe quantos dias a fatura irá abrir.</p>

            <div className="mt-6 rounded-2xl bg-page/50 border border-border/50 p-4">
              <label htmlFor="invoice-open-days" className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-text-muted">
                <CalendarDays size={15} />
                Dias em aberto
              </label>
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white border border-border px-4 focus-within:border-primary/50 transition-all">
                <input
                  id="invoice-open-days"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={invoiceOpenDays}
                  onChange={(event) => setInvoiceOpenDays(event.target.value)}
                  placeholder="Ex.: 15 ou 30"
                  className="w-full py-3 bg-transparent text-base font-black text-text-base placeholder:text-text-muted/60 outline-none"
                  required
                />
                <span className="shrink-0 text-xs font-black uppercase tracking-widest text-primary">dias</span>
              </div>
            </div>
          </div> */}
        </div>

        <div className="xl:col-span-2 overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card/40 backdrop-blur-xl shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-5 md:p-6 border-b border-border">
            <div>
              <h2 className="text-lg font-black tracking-tighter text-text-base">Extrato mensal</h2>
              <p className="text-xs text-text-muted font-medium mt-1">
                Faturas fechadas para repasse aos parceiros, conforme brindes consumidos no
                estabelecimento.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl bg-page/60 border border-border/50 px-4 py-2 text-xs font-black text-primary uppercase tracking-widest w-fit">
              <CalendarDays size={15} />
              2026
            </div>
          </div>

          <div className="md:hidden divide-y divide-border/60">
            {monthlyStatements.length === 0 ? (
              <div className="p-8 text-center text-sm font-semibold text-text-muted">
                Nenhum extrato encontrado para este estabelecimento.
              </div>
            ) : (
              monthlyStatements.map((statement) => {
                const isPaid =
                  statement.status === 'PAID' || paidInvoices.includes(statement.invoiceCode)

                return (
                  <div key={statement.invoiceCode} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-black text-text-base">{statement.month}</h3>
                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mt-1">
                          {statement.invoiceCode}
                        </p>
                      </div>
                      <InvoiceStatus isPaid={isPaid} status={statement.status} />
                    </div>

                    <div className="mt-4">
                      <MiniMetric
                        label="Brindes consumidos no mês"
                        value={statement.consumedGifts.toLocaleString('pt-BR')}
                      />
                    </div>

                    <div className="rounded-2xl bg-page/50 border border-border/50 p-4 mt-3">
                      <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                        Valor da fatura
                      </p>
                      <p className="text-xl font-black text-primary mt-1">
                        {statement.invoiceAmount.toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                      {/* <button className="inline-flex items-center justify-center gap-2 rounded-2xl bg-page/60 border border-border px-4 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all">
                        <Download size={15} />
                        Baixar PDF
                      </button> */}
                      <button
                        disabled={isPaid}
                        onClick={() => setInvoiceToConfirm(statement)}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all cursor-pointer disabled:bg-green-500 disabled:cursor-not-allowed"
                      >
                        <Check size={15} />
                        {isPaid ? 'Fatura paga' : 'Fatura paga'}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="hidden md:block w-full overflow-hidden">
            <table className="w-full table-fixed text-left">
              <thead className="bg-page/60 border-b border-border">
                <tr>
                  <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted">
                    Mês
                  </th>
                  <th className="w-[15%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">
                    Consumidos
                  </th>
                  <th className="w-[18%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">
                    Valor
                  </th>
                  {/* <th className="w-[12%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">PDF</th> */}
                  <th className="w-[15%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">
                    Status
                  </th>
                  <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {monthlyStatements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-8 text-center text-sm font-semibold text-text-muted"
                    >
                      Nenhum extrato encontrado para este estabelecimento.
                    </td>
                  </tr>
                ) : (
                  monthlyStatements.map((statement) => {
                    const isPaid =
                      statement.status === 'PAID' || paidInvoices.includes(statement.invoiceCode)
                    const canPay = statement.status === 'APPROVED'

                    return (
                      <tr
                        key={statement.invoiceCode}
                        className="hover:bg-primary/5 transition-colors"
                      >
                        <td className="px-3 lg:px-6 py-5">
                          <p className="font-black text-text-base">{statement.month}</p>
                          <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mt-1">
                            {statement.invoiceCode}
                          </p>
                        </td>
                        <td className="px-3 lg:px-6 py-5 text-center font-black text-text-base">
                          {statement.consumedGifts}
                        </td>
                        <td className="px-3 lg:px-6 py-5 text-right font-black text-primary">
                          {statement.invoiceAmount.toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          })}
                        </td>
                        {/* <td className="px-3 lg:px-6 py-5 text-center">
                          <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-page/60 border border-border px-3 py-2 text-[10px] font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all cursor-pointer">
                            <Download size={14} />
                            PDF
                          </button>
                        </td> */}
                        <td className="px-3 lg:px-6 py-5 text-center">
                          <InvoiceStatus isPaid={isPaid} status={statement.status} />
                        </td>
                        <td className="px-3 lg:px-6 py-5 text-right">
                          <button
                            disabled={isPaid || !canPay}
                            onClick={() => setInvoiceToConfirm(statement)}
                            title={
                              isPaid
                                ? 'Fatura paga'
                                : !canPay
                                  ? `Ação disponível apenas quando aprovada (Status atual: ${statement.status})`
                                  : 'Marcar como paga'
                            }
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 lg:px-4 py-2 text-[10px] font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all cursor-pointer disabled:bg-slate-400 disabled:cursor-not-allowed"
                          >
                            <Check size={14} />
                            {isPaid ? 'Pago' : 'Fatura paga'}
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {showStatusModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-[32px] border border-border bg-card p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div
                className={`flex size-12 items-center justify-center rounded-2xl ${establishment.active ? 'bg-red-500/10 text-red-500' : 'bg-green-500/10 text-green-500'}`}
              >
                <AlertCircle size={24} />
              </div>
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                aria-label="Fechar"
                className="p-2 text-text-muted hover:text-primary"
              >
                <X size={18} />
              </button>
            </div>
            <h3 className="mt-5 text-2xl font-black tracking-tighter text-text-base">
              {establishment.active ? 'Desativar' : 'Ativar'} empreendimento?
            </h3>
            <p className="mt-2 text-sm font-medium leading-relaxed text-text-muted">
              Confirme a alteração de status de{' '}
              <strong className="text-text-base">{establishment.name}</strong>.{' '}
              {establishment.active && 'O registro e seu histórico não serão excluídos.'}
            </p>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase text-text-base"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate(establishment.active)}
                className={`rounded-2xl px-5 py-3 text-xs font-black uppercase text-white disabled:opacity-50 ${establishment.active ? 'bg-red-600' : 'bg-green-600'}`}
              >
                {statusMutation.isPending
                  ? 'Salvando...'
                  : establishment.active
                    ? 'Desativar'
                    : 'Ativar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {invoiceToConfirm && !selectedInvoiceIsPaid && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <FileText size={22} />
              </div>
              <button
                onClick={() => setInvoiceToConfirm(null)}
                className="text-text-muted hover:text-primary transition-colors p-2"
              >
                <X size={18} />
              </button>
            </div>

            <h3 className="text-2xl font-black tracking-tighter text-text-base mt-5">
              Confirmar pagamento?
            </h3>
            <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
              Confirme que a GAV Resorts realizou o repasse da fatura de{' '}
              <strong className="text-text-base">{invoiceToConfirm.month}</strong> para o
              estabelecimento <strong className="text-text-base">{partner.name}</strong>.
            </p>

            <div className="rounded-3xl bg-page/50 border border-border/50 p-4 mt-5 space-y-3">
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Fatura</span>
                <span className="font-black text-text-base">{invoiceToConfirm.invoiceCode}</span>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Brindes consumidos</span>
                <span className="font-black text-text-base">{invoiceToConfirm.consumedGifts}</span>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Valor</span>
                <span className="font-black text-primary">
                  {invoiceToConfirm.invoiceAmount.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
              <button
                onClick={() => setInvoiceToConfirm(null)}
                className="cursor-pointer rounded-2xl border border-border bg-page/60 px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all"
              >
                Cancelar
              </button>
              <button
                disabled={markPaidMutation.isPending}
                onClick={handleConfirmPayment}
                className="cursor-pointer rounded-2xl bg-primary px-5 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {markPaidMutation.isPending ? 'Processando...' : 'Confirmar pagamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-page/50 border border-border/50 p-4 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</p>
        <p className="text-sm font-bold text-text-base truncate mt-1">{value}</p>
      </div>
    </div>
  )
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-page/50 border border-border/50 p-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</p>
      <p className="text-sm font-black text-text-base mt-1">{value}</p>
    </div>
  )
}

function InvoiceStatus({ isPaid, status }: { isPaid: boolean; status?: StatementStatus }) {
  let label = isPaid ? 'Repassado' : 'Fatura fechada'
  let colorClass = isPaid ? 'bg-green-500/10 text-green-500' : 'bg-orange-500/10 text-orange-500'

  if (status) {
    switch (status) {
      case 'PAID':
      case 'APPROVED':
        label = 'Repassado'
        colorClass = 'bg-green-500/10 text-green-500'
        break
      case 'SUBMITTED':
      case 'IN_REVIEW':
        label = 'Em Análise'
        colorClass = 'bg-blue-500/10 text-blue-500'
        break
      case 'REJECTED':
        label = 'Rejeitado'
        colorClass = 'bg-red-500/10 text-red-500'
        break
      case 'PENDING_ATTACHMENT':
        label = 'Pendente NF'
        colorClass = 'bg-amber-500/10 text-amber-500'
        break
      case 'OPEN':
        label = 'Em Aberto'
        colorClass = 'bg-slate-500/10 text-slate-500'
        break
      default:
        label = 'Fatura fechada'
        colorClass = 'bg-orange-500/10 text-orange-500'
        break
    }
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${colorClass}`}
    >
      {label}
    </span>
  )
}
