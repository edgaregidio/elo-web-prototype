import { useState, useMemo, type ReactNode } from 'react'
import {
  Users,
  Ticket,
  HandCoins,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Percent,
  Calculator,
  Store,
} from 'lucide-react'
// import { MOCK_DASHBOARD_DATA } from '../mocks/dashboardMock';
import { useQuery } from '@tanstack/react-query'
import { getDashboardSummary } from '../features/dashboard/api/get-dashboard-summary'
import { recentBillings } from '../features/dashboard/recent-billings'
import { countEstablishments, inactiveNote } from '../features/dashboard/establishment-count'
import { StatusBadge } from '../components/list/StatusBadge'
import { formatCentsBRL, formatDateTime } from '../lib/format'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'
import { PageHeader } from '../components/@core/PageHeader'

function formatYearMonth(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}`
}

export function Dashboard() {
  const { canViewMonetaryTotals } = usePermission()
  // O estado do grafico mocado saiu junto com ele: os unicos usos viviam no
  // bloco JSX comentado nas linhas ~342-388 ("GRAFICO MOCADO DESATIVADO").

  const [showCalendar, setShowCalendar] = useState(false)
  const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear())
  const [startMonth, setStartMonth] = useState<Date | null>(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  )
  const [endMonth, setEndMonth] = useState<Date | null>(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  )

  // Filtro anterior com envio de datas completas YYYY-MM-DD (comentado):
  // O backend do resumo exige estritamente o formato YYYY-MM (mês calendário completo).
  // const selectedRange = useMemo(() => {
  //   if (!startDate || !endDate) return null
  //   return {
  //     from: formatDateKey(startDate),
  //     to: formatDateKey(endDate),
  //     selection: `${formatDateKey(startDate)}:${formatDateKey(endDate)}`,
  //   }
  // }, [startDate, endDate])

  // Filtro de mês e ano (YYYY-MM): seleciona o mês/ano completo e não engana o usuário permitindo escolha de dias na UI.
  const selectedRange = useMemo(() => {
    if (!startMonth || !endMonth) return null

    return {
      from: formatYearMonth(startMonth),
      to: formatYearMonth(endMonth),
      selection: `${formatYearMonth(startMonth)}:${formatYearMonth(endMonth)}`,
    }
  }, [startMonth, endMonth])

  const summaryQuery = useQuery({
    queryKey: queryKeys.dashboard.summary(
      selectedRange?.from,
      selectedRange?.to,
      selectedRange?.selection,
    ),
    queryFn: () => getDashboardSummary(selectedRange ?? {}),
    enabled: selectedRange !== null,
  })

  /* 
    MOCK DATA DE GRÁFICOS DESATIVADO / COMENDED:
    O backend atual não possui rota de série temporal diária/horária para o gráfico de fluxo de vouchers.
    Mantido comentado para implementação futura quando a API disponibilizar a rota.

  const currentChartData = useMemo(() => {
    const data = MOCK_DASHBOARD_DATA.charts[period];
    if (!startDate || !endDate) return data;

    const diffTime = Math.abs(endDate.getTime() - startDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    return data.map(item => ({
        ...item,
        vouchers: Math.floor(item.vouchers * (diffDays * 0.5 + 0.5)),
        repayment: item.repayment * (diffDays * 0.5 + 0.5)
    }));
  }, [period, startDate, endDate]);

  const maxVal = Math.max(...currentChartData.map(d => d.vouchers));
  */

  const accumulatedRepayment = useMemo(() => {
    const establishments = summaryQuery.data?.establishments ?? []
    const totalCents = establishments.reduce((acc, est) => {
      const estTotal = est.statements.reduce((sum, st) => sum + (st.totalDueCents ?? 0), 0)
      return acc + estTotal
    }, 0)
    return totalCents / 100
  }, [summaryQuery.data])

  // Os cinco últimos parceiros a faturar. A regra mora em
  // `features/dashboard/recent-billings` porque é domínio, não tela — e
  // porque páginas não têm teste neste repo.
  const recentPartners = useMemo(
    () => recentBillings(summaryQuery.data?.establishments ?? []),
    [summaryQuery.data],
  )

  const summaryTotals = useMemo(() => {
    const establishments = summaryQuery.data?.establishments ?? []
    const issuedCount = establishments.reduce((total, item) => total + item.issuedCount, 0)
    const consumedCount = establishments.reduce((total, item) => total + item.consumedCount, 0)
    const expiredCount = establishments.reduce((total, item) => total + item.expiredCount, 0)

    return {
      establishmentCount: countEstablishments(establishments),
      issuedCount,
      consumedCount,
      expiredCount,
      usageRate: issuedCount > 0 ? (consumedCount / issuedCount) * 100 : null,
    }
  }, [summaryQuery.data])

  const MONTH_NAMES = [
    'Jan',
    'Fev',
    'Mar',
    'Abr',
    'Mai',
    'Jun',
    'Jul',
    'Ago',
    'Set',
    'Out',
    'Nov',
    'Dez',
  ]

  const handleMonthClick = (monthIndex: number) => {
    const selectedDate = new Date(calendarYear, monthIndex, 1)

    if (!startMonth || (startMonth && endMonth)) {
      setStartMonth(selectedDate)
      setEndMonth(null)
    } else {
      if (selectedDate < startMonth) {
        setEndMonth(startMonth)
        setStartMonth(selectedDate)
      } else {
        setEndMonth(selectedDate)
      }
    }
  }

  const renderMonths = () => {
    return MONTH_NAMES.map((monthName, index) => {
      const current = new Date(calendarYear, index, 1)
      const isStart = startMonth && current.getTime() === startMonth.getTime()
      const isEnd = endMonth && current.getTime() === endMonth.getTime()
      const isBetween = startMonth && endMonth && current > startMonth && current < endMonth
      const isSelected = isStart || isEnd || isBetween

      return (
        <button
          key={monthName}
          onClick={(e) => {
            e.stopPropagation()
            handleMonthClick(index)
          }}
          className={`h-10 w-full flex items-center justify-center text-[11px] font-black uppercase transition-all relative
            ${isStart ? 'bg-primary text-white rounded-l-xl z-10 shadow-lg' : ''}
            ${isEnd ? 'bg-primary text-white rounded-r-xl z-10 shadow-lg' : ''}
            ${isBetween ? 'bg-primary/20 text-primary' : ''}
            ${!isSelected ? 'text-text-base hover:bg-input rounded-xl' : ''}
            ${(isStart && isEnd) || (isStart && !endMonth) ? 'rounded-xl' : ''}
          `}
        >
          {monthName}
        </button>
      )
    })
  }

  const summaryValue = (value: string) => (summaryQuery.isPending ? '—' : value)

  const stats: {
    label: string
    value: string
    /**
     * Linha discreta na linha do ícone (ver o card abaixo); hoje só o card de
     * estabelecimentos usa.
     */
    note?: string | null
    icon: ReactNode
    color: string
  }[] = [
    {
      label: 'Estabelecimentos',
      // Os listados, inativos inclusive (ver `countEstablishments`): são eles
      // que os cards ao lado somam. Os inativos vão à parte, na nota.
      value: summaryValue(summaryTotals.establishmentCount.listed.toLocaleString('pt-BR')),
      note: summaryQuery.isPending ? null : inactiveNote(summaryTotals.establishmentCount.inactive),
      icon: <Users />,
      color: 'bg-blue-500',
    },
    {
      label: 'Vouchers Emitidos',
      value: summaryValue(summaryTotals.issuedCount.toLocaleString('pt-BR')),
      icon: <Ticket />,
      color: 'bg-primary',
    },
    {
      label: 'Vouchers Consumidos',
      value: summaryValue(summaryTotals.consumedCount.toLocaleString('pt-BR')),
      icon: <CheckCircle2 />,
      color: 'bg-green-500',
    },
    {
      label: 'Vouchers Expirados',
      value: summaryValue(summaryTotals.expiredCount.toLocaleString('pt-BR')),
      icon: <Calculator />,
      color: 'bg-teal-600',
    },
    {
      label: 'Taxa de Uso',
      value: summaryValue(
        summaryTotals.usageRate === null ? '—' : `${summaryTotals.usageRate.toFixed(1)}%`,
      ),
      icon: <Percent />,
      color: 'bg-orange-500',
    },
  ]

  return (
    <div
      className="flex flex-col gap-8 animate-in fade-in duration-500 pb-10"
      onClick={() => setShowCalendar(false)}
    >
      {/* HEADER */}
      <div className="px-4 md:px-0 text-left relative z-20">
        <PageHeader
          breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Relatórios' }]}
          title="Relatórios"
          subtitle={
            <>
              <span className="block uppercase text-[10px] tracking-widest">
                Painel Administrativo GAV Resorts
              </span>
              {summaryQuery.data && (
                <span className="block mt-1 text-[10px] font-bold uppercase tracking-widest">
                  Resumo: {summaryQuery.data.range.from} a {summaryQuery.data.range.to}
                </span>
              )}
              {summaryQuery.isError && (
                <span
                  role="alert"
                  className="block mt-1 text-red-500 text-[10px] font-bold uppercase tracking-widest"
                >
                  Não foi possível carregar o resumo
                </span>
              )}
            </>
          }
          primaryAction={
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => setShowCalendar(!showCalendar)}
                className="bg-card border border-border px-5 py-3 rounded-2xl flex items-center gap-4 shadow-sm hover:border-primary/50 transition-all group"
              >
                <Calendar size={16} className="text-primary" />
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-text-base">
                  <span>
                    {startMonth
                      ? startMonth.toLocaleDateString('pt-BR', {
                          month: '2-digit',
                          year: 'numeric',
                        })
                      : 'De'}
                  </span>
                  <ArrowRight size={12} className="text-text-muted" />
                  <span>
                    {endMonth
                      ? endMonth.toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })
                      : 'Até'}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className={`text-text-muted transition-transform ${showCalendar ? 'rotate-180' : ''}`}
                />
              </button>

              {showCalendar && (
                <div className="absolute top-full left-0 sm:left-auto sm:right-0 mt-3 bg-card border border-border shadow-2xl rounded-[32px] p-6 w-[320px] animate-in slide-in-from-top-2 duration-300 z-30">
                  <div className="flex justify-between items-center mb-6">
                    <button
                      type="button"
                      aria-label="Ano anterior"
                      onClick={() => setCalendarYear((year) => year - 1)}
                      className="p-2 hover:bg-input rounded-full"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="text-[11px] font-black uppercase tracking-widest">
                      Ano: {calendarYear}
                    </span>
                    <button
                      type="button"
                      aria-label="Próximo ano"
                      onClick={() => setCalendarYear((year) => year + 1)}
                      className="p-2 hover:bg-input rounded-full"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">{renderMonths()}</div>
                </div>
              )}
            </div>
          }
        />
      </div>

      {/* GRID DE STATS DYNAMICOS REFORMULADOS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 md:gap-6 px-4 md:px-0 text-left relative z-10">
        {stats.map((stat, index) => (
          <div
            key={index}
            className="bg-card p-6 rounded-3xl border border-border flex flex-col justify-between hover:border-primary/40 transition-all group shadow-sm min-h-[140px]"
          >
            {/* A nota mora na linha do ícone, e não sob o valor: assim ela não
                muda a altura do bloco de baixo, e o valor deste card continua
                alinhado com o dos vizinhos na mesma linha da grade. */}
            <div className="flex items-start justify-between gap-2 mb-4">
              <div
                className={`w-10 h-10 ${stat.color} rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0`}
              >
                {stat.icon}
              </div>
              {/* Escondida do leitor de tela aqui, que a ouviria antes do rótulo;
                  ela é repetida junto ao valor, só para o leitor. */}
              {stat.note && (
                <p
                  aria-hidden="true"
                  className="text-[10px] font-bold text-text-muted uppercase tracking-widest text-right leading-tight"
                >
                  {stat.note}
                </p>
              )}
            </div>
            <div>
              <p className="text-[10px] font-black text-text-muted uppercase tracking-widest text-left leading-none">
                {stat.label}
              </p>
              <h3 className="text-xl md:text-2xl font-black mt-2 text-text-base text-left leading-none tracking-tighter break-words">
                {stat.value}
                {stat.note && <span className="sr-only"> ({stat.note})</span>}
              </h3>
            </div>
          </div>
        ))}
      </div>

      {/* SEÇÃO DO GRÁFICO E REPASSE ACUMULADO */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 px-4 md:px-0 relative z-[5]">
        {/* GRÁFICO MOCADO DESATIVADO E COMENTADO
        <div className="lg:col-span-2 bg-card p-6 md:p-8 rounded-[32px] border border-border flex flex-col min-h-[450px] shadow-sm overflow-hidden">
          <div className="flex justify-between items-center mb-10 text-left">
            <div>
                <h3 className="font-black text-lg text-text-base uppercase tracking-tighter text-left">Fluxo de Vouchers</h3>
                <p className="text-[10px] text-text-muted font-black uppercase tracking-widest text-left">
                    Escala: <span className="text-primary">{period}</span>
                </p>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto scrollbar-hide flex items-end justify-between gap-1 md:gap-2 pb-2">
            {currentChartData.map((item, i) => (
              <div 
                key={i} 
                className="flex-1 flex flex-col items-center group relative h-full justify-end min-w-[24px] max-w-[45px]"
                onClick={(e) => { e.stopPropagation(); setActiveIndex(activeIndex === i ? null : i); }}
              >
                <div className={`absolute -top-16 bg-slate-900 text-white text-[9px] p-3 rounded-xl transition-all duration-200 pointer-events-none shadow-2xl border border-slate-700 whitespace-nowrap
                    ${(activeIndex === i) ? 'opacity-100 translate-y-0 visible z-[100]' : 'opacity-0 translate-y-2 invisible md:group-hover:opacity-100 md:group-hover:translate-y-0 md:group-hover:visible md:group-hover:z-[100]'}
                `}>
                    <div className="flex flex-col gap-1">
                        <p className="font-black uppercase tracking-tighter border-b border-slate-700 pb-1 mb-1">{item.label}</p>
                        <p className="font-bold text-[11px]">{item.vouchers} Vouchers</p>
                        <p className="text-primary font-black">R$ {item.repayment.toFixed(2)}</p>
                    </div>
                    <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-slate-900 rotate-45 border-r border-b border-slate-700" />
                </div>

                <div 
                  className={`w-full transition-all duration-500 rounded-t-lg relative overflow-hidden cursor-pointer
                    ${activeIndex === i ? 'bg-primary' : 'bg-primary/10 md:group-hover:bg-primary'}
                  `}
                  style={{ height: `${(item.vouchers / maxVal) * 100}%` }}
                >
                    <div className="absolute inset-0 bg-gradient-to-t from-primary/20 to-transparent" />
                </div>
                <span className={`text-[8px] font-black mt-4 uppercase tracking-tighter whitespace-nowrap transition-colors text-left
                    ${activeIndex === i ? 'text-primary' : 'text-text-muted'}
                `}>
                    {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>
        */}

        {/* CARD ROXO DE REPASSE ACUMULADO (REAL VIA API) */}
        {canViewMonetaryTotals && (
          <div className="lg:col-span-3 flex flex-col gap-6 text-left relative z-[1]">
            <div className="bg-primary p-8 rounded-[32px] text-white flex flex-col justify-between shadow-2xl shadow-primary/20 relative overflow-hidden flex-1 min-h-[200px]">
              <div className="absolute top-0 right-0 p-8 opacity-10 rotate-12">
                <HandCoins size={120} />
              </div>
              <div className="relative z-10 text-left">
                <h3 className="font-black opacity-60 uppercase tracking-[0.2em] text-[10px] mb-2 text-white text-left">
                  Repasse Acumulado
                </h3>
                <p className="text-4xl font-black tracking-tighter leading-none text-white text-left">
                  {summaryQuery.isPending
                    ? '—'
                    : accumulatedRepayment.toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                </p>
                <p className="text-[10px] font-bold opacity-80 mt-6 leading-relaxed uppercase tracking-widest text-white text-left">
                  Baseado no filtro de período selecionado
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SEÇÃO: FATURAMENTOS RECENTES (REAL VIA API) */}
      <div className="bg-card p-6 md:p-8 rounded-[32px] border border-border text-left shadow-sm mt-2">
        <div className="flex items-center gap-3 mb-6">
          <Store className="text-primary" size={22} />
          <h3 className="font-black text-lg text-text-base uppercase tracking-tighter">
            Faturamentos Recentes
          </h3>
        </div>

        <div className="overflow-x-auto w-full rounded-2xl border border-border bg-input/20">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-card">
                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Parceiro
                </th>
                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-text-muted text-center">
                  Último Faturamento
                </th>
                {canViewMonetaryTotals && (
                  <th className="p-4 text-[10px] font-black uppercase tracking-widest text-text-muted text-right">
                    Repasse Devido (GAV)
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {summaryQuery.isPending && (
                <tr>
                  <td
                    colSpan={canViewMonetaryTotals ? 3 : 2}
                    className="p-6 text-center text-xs font-bold text-text-muted"
                  >
                    Carregando faturamentos...
                  </td>
                </tr>
              )}
              {summaryQuery.isSuccess && recentPartners.length === 0 && (
                <tr>
                  <td
                    colSpan={canViewMonetaryTotals ? 3 : 2}
                    className="p-6 text-center text-xs font-bold text-text-muted"
                  >
                    Nenhum faturamento no período selecionado.
                  </td>
                </tr>
              )}
              {summaryQuery.isSuccess &&
                recentPartners.map((partner) => (
                  <tr
                    key={partner.id}
                    className="border-b border-border last:border-none hover:bg-card/50 transition-colors"
                  >
                    <td className="p-4 text-xs font-bold text-text-base">
                      <div className="flex items-center gap-2.5">
                        <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <Store size={14} />
                        </div>
                        <span>{partner.name}</span>
                        {!partner.active && (
                          // O separador é só para o leitor de tela: o flex já
                          // afasta o selo visualmente, mas um espaço solto num
                          // container flex nem chega a ser renderizado.
                          <span className="shrink-0">
                            <span className="sr-only">, </span>
                            <StatusBadge tone="red" label="Inativo" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4 text-xs font-bold text-center text-text-base whitespace-nowrap">
                      {formatDateTime(partner.lastConsumptionAt)}
                    </td>
                    {canViewMonetaryTotals && (
                      <td className="p-4 text-xs font-black text-right text-primary">
                        {formatCentsBRL(partner.totalDueCents)}
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
