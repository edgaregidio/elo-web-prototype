import { Users, Ticket, TrendingUp, DollarSign } from 'lucide-react';

export function Dashboard() {
  const stats = [
    { label: 'Total Parceiros', value: '324', icon: <Users />, color: 'bg-blue-500' },
    { label: 'Vouchers Ativos', value: '1,240', icon: <Ticket />, color: 'bg-primary' },
    { label: 'Taxa de Uso', value: '76.7%', icon: <TrendingUp />, color: 'bg-green-500' },
    { label: 'Economia Gerada', value: 'R$ 12.5k', icon: <DollarSign />, color: 'bg-orange-500' },
  ];

  return (
    <div className="flex flex-col gap-8 animate-in fade-in duration-500">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Overview</h1>
        <p className="text-text-muted font-medium mt-1">Bem-vindo ao painel administrativo da GAV Resorts.</p>
      </header>

      {/* Grid de Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        {stats.map((stat, index) => (
          <div key={index} className="bg-card p-6 rounded-2xl border border-border flex items-center gap-5 hover:border-primary/50 transition-all cursor-default">
            <div className={`w-12 h-12 ${stat.color} rounded-xl flex items-center justify-center text-white`}>
              {stat.icon}
            </div>
            <div>
              <p className="text-xs font-bold text-text-muted uppercase tracking-wider">{stat.label}</p>
              <h3 className="text-2xl font-bold mt-1">{stat.value}</h3>
            </div>
          </div>
        ))}
      </div>

      {/* Seção de Gráficos (Placeholder simulando seu print) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-card p-8 rounded-3xl border border-border h-80 flex flex-col justify-between">
           <div className="flex justify-between items-center">
              <h3 className="font-bold">Evolução de Vouchers</h3>
              <select className="bg-input border border-border rounded-lg p-1 text-xs">
                <option>Últimos 7 dias</option>
              </select>
           </div>
           <div className="flex items-end justify-between h-40 px-4">
              {[40, 70, 45, 90, 65, 80, 50].map((h, i) => (
                <div key={i} className="w-8 bg-primary/20 hover:bg-primary rounded-t-lg transition-all cursor-pointer" style={{ height: `${h}%` }}></div>
              ))}
           </div>
        </div>
        <div className="bg-primary p-8 rounded-3xl text-white flex flex-col justify-between shadow-2xl shadow-primary/20">
           <h3 className="font-bold opacity-80 uppercase tracking-widest text-xs">Dica do Parceiro</h3>
           <p className="text-xl font-medium leading-tight mt-4">Alcance mais de 20% de lucro este mês ativando novos vouchers.</p>
           <button className="bg-white text-primary font-bold py-3 rounded-xl mt-6 hover:bg-opacity-90 transition-all text-sm">Ver Relatórios</button>
        </div>
      </div>
    </div>
  );
}