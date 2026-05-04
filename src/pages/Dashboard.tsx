import { useState, useMemo } from 'react';
import { 
  Users, Ticket, TrendingUp, DollarSign, 
  HandCoins, Calendar, ChevronDown, ChevronLeft, ChevronRight, ArrowRight
} from 'lucide-react';
import { MOCK_DASHBOARD_DATA } from '../mocks/dashboardMock';

type Period = 'diario' | 'semanal' | 'mensal' | 'anual';

export function Dashboard() {
  const [period, setPeriod] = useState<Period>('semanal');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  
  const [showCalendar, setShowCalendar] = useState(false);
  const [startDate, setStartDate] = useState<Date | null>(new Date(2026, 4, 1));
  const [endDate, setEndDate] = useState<Date | null>(new Date(2026, 4, 4));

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
  
  const dynamicStats = useMemo(() => {
    const totalVouchers = currentChartData.reduce((acc, curr) => acc + curr.vouchers, 0);
    const totalRepayment = currentChartData.reduce((acc, curr) => acc + curr.repayment, 0);
    return { vouchers: totalVouchers, repayment: totalRepayment, economy: totalRepayment * 1.4 };
  }, [currentChartData]);

  const maxVal = Math.max(...currentChartData.map(d => d.vouchers));
  const handleResetActive = () => setActiveIndex(null);

  const handleDateClick = (current: Date) => {
    if (!startDate || (startDate && endDate)) {
      setStartDate(current);
      setEndDate(null);
    } else {
      if (current < startDate) {
        setEndDate(startDate);
        setStartDate(current);
      } else {
        setEndDate(current);
      }
    }
  };

  const renderDays = () => {
    const days = [];
    for (let i = 1; i <= 31; i++) {
      const current = new Date(2026, 4, i);
      const isStart = startDate && current.getTime() === startDate.getTime();
      const isEnd = endDate && current.getTime() === endDate.getTime();
      const isBetween = startDate && endDate && current > startDate && current < endDate;
      const isSelected = isStart || isEnd || isBetween;

      days.push(
        <button
          key={i}
          onClick={(e) => { e.stopPropagation(); handleDateClick(current); }}
          className={`h-10 w-full flex items-center justify-center text-[10px] font-black transition-all relative
            ${isStart ? 'bg-primary text-white rounded-l-full z-10 shadow-lg' : ''}
            ${isEnd ? 'bg-primary text-white rounded-r-full z-10 shadow-lg' : ''}
            ${isBetween ? 'bg-primary/20 text-primary' : ''}
            ${!isSelected ? 'text-text-base hover:bg-input rounded-md' : ''}
            ${(isStart && isEnd) || (isStart && !endDate) ? 'rounded-full' : ''}
          `}
        >
          {i}
        </button>
      );
    }
    return days;
  };

  const stats = [
    { label: 'Total Parceiros', value: MOCK_DASHBOARD_DATA.stats.partners, icon: <Users />, color: 'bg-blue-500' },
    { label: 'Vouchers Emitidos', value: dynamicStats.vouchers.toLocaleString(), icon: <Ticket />, color: 'bg-primary' },
    { label: 'Taxa de Uso', value: MOCK_DASHBOARD_DATA.stats.usageRate, icon: <TrendingUp />, color: 'bg-green-500' },
    { label: 'Economia Gerada', value: dynamicStats.economy.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), icon: <DollarSign />, color: 'bg-orange-500' },
    { label: 'Total de Repasse', value: dynamicStats.repayment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), icon: <HandCoins />, color: 'bg-purple-600' },
  ];

  return (
    <div className="flex flex-col gap-8 animate-in fade-in duration-500 pb-10" onClick={() => { handleResetActive(); setShowCalendar(false); }}>
      
      <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 px-4 md:px-0 text-left relative z-[50]">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-text-base text-left">Overview</h1>
          <p className="text-text-muted font-medium mt-1 uppercase text-[10px] tracking-widest text-left">Painel Administrativo GAV Resorts</p>
        </div>

        <div className="flex flex-col md:flex-row items-start md:items-center gap-3">
            <div className="flex items-center gap-1 bg-card border border-border p-1 rounded-2xl shadow-sm w-full md:w-auto" onClick={(e) => e.stopPropagation()}>
                {(['diario', 'semanal', 'mensal', 'anual'] as Period[]).map((p) => (
                    <button
                        key={p}
                        onClick={() => { setPeriod(p); handleResetActive(); }}
                        className={`flex-1 md:flex-none px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all duration-300 ${
                            period === p ? 'bg-primary text-white shadow-lg' : 'hover:bg-input text-text-muted'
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
                    <ChevronDown size={14} className={`text-text-muted transition-transform ${showCalendar ? 'rotate-180' : ''}`} />
                </button>

                {showCalendar && (
                    <div className="absolute top-full right-0 mt-3 bg-card border border-border shadow-2xl rounded-[32px] p-6 w-[320px] animate-in slide-in-from-top-2 duration-300 z-[100]">
                        <div className="flex justify-between items-center mb-6">
                            <button className="p-2 hover:bg-input rounded-full"><ChevronLeft size={16}/></button>
                            <span className="text-[11px] font-black uppercase tracking-widest">Maio 2026</span>
                            <button className="p-2 hover:bg-input rounded-full"><ChevronRight size={16}/></button>
                        </div>
                        <div className="grid grid-cols-7 gap-y-1 text-center">
                            {['D','S','T','Q','Q','S','S'].map(d => (
                                <span key={d} className="text-[9px] font-black text-text-muted mb-2 uppercase">{d}</span>
                            ))}
                            {renderDays()}
                        </div>
                    </div>
                )}
            </div>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 md:gap-6 px-4 md:px-0 text-left relative z-[10]">
        {stats.map((stat, index) => (
          <div key={index} className="bg-card p-6 rounded-3xl border border-border flex flex-col justify-between hover:border-primary/40 transition-all group shadow-sm min-h-[140px]">
            <div className={`w-10 h-10 ${stat.color} rounded-2xl flex items-center justify-center text-white mb-4 shadow-lg`}>
              {stat.icon}
            </div>
            <div>
              <p className="text-[10px] font-black text-text-muted uppercase tracking-widest text-left leading-none">{stat.label}</p>
              <h3 className="text-xl md:text-2xl font-black mt-2 text-text-base text-left leading-none tracking-tighter">{stat.value}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 px-4 md:px-0 relative z-[5]">
        <div className="lg:col-span-2 bg-card p-6 md:p-8 rounded-[32px] border border-border flex flex-col min-h-[450px] shadow-sm overflow-visible">
          <div className="flex justify-between items-center mb-10 text-left">
            <div>
                <h3 className="font-black text-lg text-text-base uppercase tracking-tighter text-left">Fluxo de Vouchers</h3>
                <p className="text-[10px] text-text-muted font-black uppercase tracking-widest text-left">
                    Escala: <span className="text-primary">{period}</span>
                </p>
            </div>
          </div>

          <div className="flex-1 flex items-end justify-between gap-2 min-w-full pb-2 overflow-visible">
            {currentChartData.map((item, i) => (
              <div 
                key={i} 
                className="flex-1 flex flex-col items-center group relative h-full justify-end min-w-[30px] overflow-visible"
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
                  className={`w-full max-w-[40px] transition-all duration-500 rounded-t-lg relative overflow-hidden cursor-pointer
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

        <div className="flex flex-col gap-6 text-left relative z-[1]">
            <div className="bg-primary p-8 rounded-[32px] text-white flex flex-col justify-between shadow-2xl shadow-primary/20 relative overflow-hidden flex-1 min-h-[300px]">
                <div className="absolute top-0 right-0 p-8 opacity-10 rotate-12">
                    <HandCoins size={120} />
                </div>
                <div className="relative z-10 text-left">
                    <h3 className="font-black opacity-60 uppercase tracking-[0.2em] text-[10px] mb-2 text-white text-left">Repasse Acumulado</h3>
                    <p className="text-4xl font-black tracking-tighter leading-none text-white text-left">
                        {dynamicStats.repayment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </p>
                    <p className="text-[10px] font-bold opacity-80 mt-6 leading-relaxed uppercase tracking-widest text-white text-left">
                        Baseado no filtro: {period}
                    </p>
                </div>
                <button className="bg-white text-primary font-black py-4 rounded-2xl mt-6 hover:scale-[1.02] transition-all text-[10px] uppercase tracking-[0.2em] relative z-10 shadow-xl">
                    Liquidar Repasses
                </button>
            </div>

            <div className="bg-card border border-border p-6 rounded-[32px] flex items-center justify-between shadow-sm">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-green-500/10 text-green-500 rounded-2xl flex items-center justify-center">
                        <TrendingUp />
                    </div>
                    <div>
                        <h4 className="text-sm font-black text-text-base leading-none uppercase tracking-tighter text-left">Meta do Mês</h4>
                        <p className="text-[9px] font-bold text-text-muted mt-1 uppercase tracking-widest text-left">88% Concluída</p>
                    </div>
                </div>
                <ChevronDown size={20} className="text-text-muted" />
            </div>
        </div>
      </div>
    </div>
  );
}