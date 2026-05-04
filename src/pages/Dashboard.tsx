import { useState, useMemo } from 'react';
import { 
  Users, Ticket, TrendingUp, DollarSign, 
  HandCoins, Calendar, 
  ChevronDown
} from 'lucide-react';
import { MOCK_DASHBOARD_DATA } from '../mocks/dashboardMock';

type Period = 'diario' | 'semanal' | 'mensal' | 'anual';

export function Dashboard() {
  const [period, setPeriod] = useState<Period>('semanal');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const currentChartData = MOCK_DASHBOARD_DATA.charts[period];
  
  const dynamicStats = useMemo(() => {
    const totalVouchers = currentChartData.reduce((acc, curr) => acc + curr.vouchers, 0);
    const totalRepayment = currentChartData.reduce((acc, curr) => acc + curr.repayment, 0);
    
    const economy = totalRepayment * 1.4;

    return {
      vouchers: totalVouchers,
      repayment: totalRepayment,
      economy: economy
    };
  }, [period]);

  const maxVal = Math.max(...currentChartData.map(d => d.vouchers));

  const stats = [
    { label: 'Total Parceiros', value: MOCK_DASHBOARD_DATA.stats.partners, icon: <Users />, color: 'bg-blue-500' },
    { label: 'Vouchers Emitidos', value: dynamicStats.vouchers.toLocaleString(), icon: <Ticket />, color: 'bg-primary' },
    { label: 'Taxa de Uso', value: MOCK_DASHBOARD_DATA.stats.usageRate, icon: <TrendingUp />, color: 'bg-green-500' },
    { label: 'Economia Gerada', value: dynamicStats.economy.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), icon: <DollarSign />, color: 'bg-orange-500' },
    { 
        label: 'Total de Repasse', 
        value: dynamicStats.repayment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), 
        icon: <HandCoins />, 
        color: 'bg-purple-600' 
    },
  ];

  const handleResetActive = () => setActiveIndex(null);

  return (
    <div className="flex flex-col gap-8 animate-in fade-in duration-500 pb-10" onClick={handleResetActive}>
      
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-4 md:px-0 text-left relative z-[20]">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-text-base">Overview</h1>
          <p className="text-text-muted font-medium mt-1 uppercase text-[10px] tracking-widest">Painel Administrativo GAV Resorts</p>
        </div>

        <div className="flex flex-wrap items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1 bg-card border border-border p-1 rounded-2xl shadow-sm">
            {(['diario', 'semanal', 'mensal', 'anual'] as Period[]).map((p) => (
                <button
                key={p}
                onClick={() => { setPeriod(p); handleResetActive(); }}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all duration-300 ${
                    period === p ? 'bg-primary text-white shadow-lg' : 'hover:bg-input text-text-muted'
                }`}
                >
                {p}
                </button>
            ))}
            </div>

            <div className="relative bg-card border border-border px-4 py-2 rounded-2xl flex items-center gap-3 shadow-sm hover:border-primary/50 transition-all cursor-pointer">
                <Calendar size={16} className="text-primary" />
                <input 
                    type="date" 
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="bg-transparent text-[10px] font-black uppercase outline-none text-text-base cursor-pointer"
                />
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
              <p className="text-[10px] font-black text-text-muted uppercase tracking-widest leading-none">{stat.label}</p>
              <h3 className="text-xl md:text-2xl font-black mt-2 text-text-base leading-none tracking-tighter">{stat.value}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 px-4 md:px-0 relative z-[5]">
        <div className="lg:col-span-2 bg-card p-6 md:p-8 rounded-[32px] border border-border flex flex-col min-h-[450px] shadow-sm overflow-visible">
          <div className="flex justify-between items-center mb-10 text-left">
            <div>
                <h3 className="font-black text-lg text-text-base uppercase tracking-tighter">Fluxo de Vouchers</h3>
                <p className="text-[10px] text-text-muted font-black uppercase tracking-widest">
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
                <div className={`
                    absolute -top-16 bg-slate-900 text-white text-[9px] p-3 rounded-xl transition-all duration-200 pointer-events-none shadow-2xl border border-slate-700 whitespace-nowrap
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
                <span className={`text-[8px] font-black mt-4 uppercase tracking-tighter whitespace-nowrap transition-colors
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
                <div className="relative z-10">
                    <h3 className="font-black opacity-60 uppercase tracking-[0.2em] text-[10px] mb-2 text-white">Repasse Acumulado</h3>
                    <p className="text-4xl font-black tracking-tighter leading-none text-white">
                        {dynamicStats.repayment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </p>
                    <p className="text-[10px] font-bold opacity-80 mt-6 leading-relaxed uppercase tracking-widest text-white">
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
                        <h4 className="text-sm font-black text-text-base leading-none uppercase tracking-tighter">Meta do Mês</h4>
                        <p className="text-[9px] font-bold text-text-muted mt-1 uppercase tracking-widest">88% Concluída</p>
                    </div>
                </div>
                <ChevronDown size={20} className="text-text-muted" />
            </div>
        </div>
      </div>
    </div>
  );
}