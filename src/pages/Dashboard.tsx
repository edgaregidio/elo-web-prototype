import { useState, useMemo } from 'react'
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
import { listEstablishments } from '../features/establishments/api/establishments-api'
import { queryKeys } from '../lib/query/query-keys'

type Period = 'diario' | 'semanal' | 'mensal' | 'anual'

function formatYearMonth(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}`
}

function formatDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function getPeriodRange(period: Period, today = new Date()) {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const start = new Date(end)

  if (period === 'semanal') {
    start.setDate(start.getDate() - 6)
  } else if (period === 'mensal') {
    start.setDate(start.getDate() - 29)
  } else if (period === 'anual') {
    start.setFullYear(start.getFullYear() - 1)
  }

  return { start, end }
}

export function Dashboard() {
  const [period, setPeriod] = useState<Period>('semanal')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const [showCalendar, setShowCalendar] = useState(false)
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  )
  const [startDate, setStartDate] = useState<Date | null>(() => getPeriodRange('semanal').start)
  const [endDate, setEndDate] = useState<Date | null>(() => getPeriodRange('semanal').end)

  const selectedRange = useMemo(() => {
    if (!startDate || !endDate) return null

    return {
      from: formatYearMonth(startDate),
      to: formatYearMonth(endDate),
      selection: `${formatDateKey(startDate)}:${formatDateKey(endDate)}`,
    }
  }, [startDate, endDate])

  const summaryQuery = useQuery({
    queryKey: queryKeys.dashboard.summary(
      selectedRange?.from,
      selectedRange?.to,
      selectedRange?.selection,
    ),
    queryFn: () => getDashboardSummary(selectedRange ?? {}),
    enabled: selectedRange !== null,
  })

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: () => listEstablishments(),
  })

  const establishmentMap = useMemo(() => {
    if (!establishmentsQuery.data) return new Map<string, string>()
    const items = Array.isArray(establishmentsQuery.data)
      ? establishmentsQuery.data
      : (establishmentsQuery.data as { items?: any[] }).items ?? []
    return new Map(items.map((est: any) => [est.id, est.name || est.id]))
  }, [establishmentsQuery.data])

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

  const realPartnersList = useMemo(() => {
    const establishments = summaryQuery.data?.establishments ?? []
    return establishments.map((est) => {
      const name =
        establishmentMap.get(est.establishmentId) || `Parceiro (${est.establishmentId.slice(0, 8)})`
      const totalDueCents = est.statements.reduce((sum, st) => sum + (st.totalDueCents ?? 0), 0)
      return {
        id: est.establishmentId,
        name,
        scannedCount: est.consumedCount,
        totalRepayment: totalDueCents / 100,
      }
    })
  }, [summaryQuery.data, establishmentMap])

  const handleResetActive = () => setActiveIndex(null)

  const handlePeriodChange = (nextPeriod: Period) => {
    const range = getPeriodRange(nextPeriod)
    setPeriod(nextPeriod)
    setStartDate(range.start)
    setEndDate(range.end)
    setCalendarMonth(new Date(range.end.getFullYear(), range.end.getMonth(), 1))
    setShowCalendar(false)
    handleResetActive()
  }

  const summaryTotals = useMemo(() => {
    const establishments = summaryQuery.data?.establishments ?? []
    const issuedCount = establishments.reduce((total, item) => total + item.issuedCount, 0)
    const consumedCount = establishments.reduce((total, item) => total + item.consumedCount, 0)
    const expiredCount = establishments.reduce((total, item) => total + item.expiredCount, 0)

    return {
      establishmentCount: establishments.length,
      issuedCount,
      consumedCount,
      expiredCount,
      usageRate: issuedCount > 0 ? (consumedCount / issuedCount) * 100 : null,
    }
  }, [summaryQuery.data])

  const handleDateClick = (current: Date) => {
    if (!startDate || (startDate && endDate)) {
      setStartDate(current)
      setEndDate(null)
    } else {
      if (current < startDate) {
        setEndDate(startDate)
        setStartDate(current)
      } else {
        setEndDate(current)
      }
    }
  }

  const renderDays = () => {
    const days = []
    const daysInMonth = new Date(
      calendarMonth.getFullYear(),
      calendarMonth.getMonth() + 1,
      0,
    ).getDate()

    for (let i = 1; i <= daysInMonth; i++) {
      const current = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), i)
      const isStart = startDate && current.getTime() === startDate.getTime()
      const isEnd = endDate && current.getTime() === endDate.getTime()
      const isBetween = startDate && endDate && current > startDate && current < endDate
      const isSelected = isStart || isEnd || isBetween

      days.push(
        <button
          key={i}
          onClick={(e) => {
            e.stopPropagation()
            handleDateClick(current)
          }}
          className={`h-10 w-full flex items-center justify-center text-[10px] font-black transition-all relative
            ${isStart ? 'bg-primary text-white rounded-l-full z-10 shadow-lg' : ''}
            ${isEnd ? 'bg-primary text-white rounded-r-full z-10 shadow-lg' : ''}
            ${isBetween ? 'bg-primary/20 text-primary' : ''}
            ${!isSelected ? 'text-text-base hover:bg-input rounded-md' : ''}
            ${(isStart && isEnd) || (isStart && !endDate) ? 'rounded-full' : ''}
          `}
        >
          {i}
        </button>,
      )
    }
    return days
  }

  const summaryValue = (value: string) => (summaryQuery.isPending ? '—' : value)

  const stats = [
    {
      label: 'Estabelecimentos',
      value: summaryValue(summaryTotals.establishmentCount.toLocaleString('pt-BR')),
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
      onClick={() => {
        handleResetActive()
        setShowCalendar(false)
      }}
    >
      {/* HEADER */}
      <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 px-4 md:px-0 text-left relative z-20">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-text-base text-left">Overview</h1>
          <p className="text-text-muted font-medium mt-1 uppercase text-[10px] tracking-widest text-left">
            Painel Administrativo GAV Resorts
          </p>
          {summaryQuery.data && (
            <p className="text-text-muted mt-1 text-[10px] font-bold uppercase tracking-widest">
              Resumo: {summaryQuery.data.range.from} a {summaryQuery.data.range.to}
            </p>
          )}
          {summaryQuery.isError && (
            <p
              role="alert"
              className="text-red-500 mt-1 text-[10px] font-bold uppercase tracking-widest"
            >
              Não foi possível carregar o resumo
            </p>
          )}
        </div>

        <div className="flex flex-col md:flex-row items-start md:items-center gap-3">
          <div
            className="flex items-center gap-1 bg-card border border-border p-1 rounded-2xl shadow-sm w-full md:w-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {(['diario', 'semanal', 'mensal', 'anual'] as Period[]).map((p) => (
              <button
                key={p}
                onClick={() => handlePeriodChange(p)}
                className={`flex-1 md:flex-none px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all duration-300 ${
                  period === p
                    ? 'bg-primary text-white shadow-lg'
                    : 'hover:bg-input text-text-muted'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowCalendar(!showCalendar)}
              className="bg-card border border-border px-5 py-3 rounded-2xl flex items-center gap-4 shadow-sm hover:border-primary/50 transition-all group"
            >
              <Calendar size={16} className="text-primary" />
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-text-base">
                <span>{startDate ? startDate.toLocaleDateString('pt-BR') : 'De'}</span>
                <ArrowRight size={12} className="text-text-muted" />
                <span>{endDate ? endDate.toLocaleDateString('pt-BR') : 'Até'}</span>
              </div>
              <ChevronDown
                size={14}
                className={`text-text-muted transition-transform ${showCalendar ? 'rotate-180' : ''}`}
              />
            </button>

            {showCalendar && (
              <div className="absolute top-full right-0 mt-3 bg-card border border-border shadow-2xl rounded-[32px] p-6 w-[320px] animate-in slide-in-from-top-2 duration-300 z-30">
                <div className="flex justify-between items-center mb-6">
                  <button
                    type="button"
                    aria-label="Mês anterior"
                    onClick={() =>
                      setCalendarMonth(
                        (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1),
                      )
                    }
                    className="p-2 hover:bg-input rounded-full"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-[11px] font-black uppercase tracking-widest">
                    {calendarMonth.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                  </span>
                  <button
                    type="button"
                    aria-label="Próximo mês"
                    onClick={() =>
                      setCalendarMonth(
                        (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1),
                      )
                    }
                    className="p-2 hover:bg-input rounded-full"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-y-1 text-center">
                  {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, dayIndex) => (
                    <span
                      key={`${day}-${dayIndex}`}
                      className="text-[9px] font-black text-text-muted mb-2 uppercase"
                    >
                      {day}
                    </span>
                  ))}
                  {renderDays()}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* GRID DE STATS DYNAMICOS REFORMULADOS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 md:gap-6 px-4 md:px-0 text-left relative z-[10]">
        {stats.map((stat, index) => (
          <div
            key={index}
            className="bg-card p-6 rounded-3xl border border-border flex flex-col justify-between hover:border-primary/40 transition-all group shadow-sm min-h-[140px]"
          >
            <div
              className={`w-10 h-10 ${stat.color} rounded-2xl flex items-center justify-center text-white mb-4 shadow-lg`}
            >
              {stat.icon}
            </div>
            <div>
              <p className="text-[10px] font-black text-text-muted uppercase tracking-widest text-left leading-none">
                {stat.label}
              </p>
              <h3 className="text-xl md:text-2xl font-black mt-2 text-text-base text-left leading-none tracking-tighter break-words">
                {stat.value}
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
      </div>

      {/* SEÇÃO: LISTAGEM DE PERFORMANCE POR PARCEIROS (REAL VIA API) */}
      <div className="bg-card p-6 md:p-8 rounded-[32px] border border-border text-left shadow-sm mt-2">
        <div className="flex items-center gap-3 mb-6">
          <Store className="text-primary" size={22} />
          <h3 className="font-black text-lg text-text-base uppercase tracking-tighter">
            Leituras por Parceiros Credenciados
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
                  Brindes Lidos (QR)
                </th>
                <th className="p-4 text-[10px] font-black uppercase tracking-widest text-text-muted text-right">
                  Repasse Devido (GAV)
                </th>
              </tr>
            </thead>
            <tbody>
              {summaryQuery.isPending && (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-xs font-bold text-text-muted">
                    Carregando dados dos parceiros...
                  </td>
                </tr>
              )}
              {summaryQuery.isSuccess && realPartnersList.length === 0 && (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-xs font-bold text-text-muted">
                    Nenhum parceiro com dados no período selecionado.
                  </td>
                </tr>
              )}
              {summaryQuery.isSuccess &&
                realPartnersList.map((partner) => (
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
                      </div>
                    </td>
                    <td className="p-4 text-xs font-black text-center text-text-base">
                      {partner.scannedCount}
                    </td>
                    <td className="p-4 text-xs font-black text-right text-primary">
                      {partner.totalRepayment.toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
