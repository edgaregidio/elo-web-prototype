import { useState, useMemo } from 'react';
import { 
  Search, MoreVertical, Mail, Globe, 
  Building2, MapPin 
} from 'lucide-react';
import { MOCK_PARTNERS } from '../mocks/partnersMock';

type PartnerStatus = 'Todos' | 'Ativo' | 'Inativo';

export function Partners() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<PartnerStatus>('Ativo');

  const filteredPartners = useMemo(() => {
    const normalize = (text: string) => 
      text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

    const normalizedSearch = normalize(searchTerm);

    return MOCK_PARTNERS
      .filter(partner => {
        const matchesStatus = statusFilter === 'Todos' || partner.status === statusFilter;
        const matchesSearch = normalizedSearch === '' || 
          normalize(partner.name).includes(normalizedSearch) ||
          normalize(partner.city).includes(normalizedSearch);
        return matchesStatus && matchesSearch;
      })
      .sort((a, b) => {
        if (a.status === 'Ativo' && b.status !== 'Ativo') return -1;
        if (a.status !== 'Ativo' && b.status === 'Ativo') return 1;
        return 0;
      });
  }, [searchTerm, statusFilter]);

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      
      {/* Header Responsivo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">Parceiros</h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">Gerencie a rede GAV Resorts.</p>
        </div>

        {/* <button
          type="button"
          onClick={() => Teste()}
          className="flex items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-6 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
        >
          <Plus size={20} />
          <span className="hidden xs:inline">NOVO PARCEIRO</span>
          <span className="xs:hidden">NOVO</span>
        </button> */}
      </div>

      {/* Toolbar Dinâmica */}
      <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-primary transition-colors" size={20} />
          <input 
            type="text" 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Nome ou cidade..." 
            className="w-full bg-card/50 backdrop-blur-md border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary transition-all text-sm font-medium"
          />
        </div>

        <div className="flex items-center justify-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl backdrop-blur-md overflow-x-auto">
          {(['Todos', 'Ativo', 'Inativo'] as PartnerStatus[]).map((f) => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                statusFilter === f ? 'bg-primary text-white shadow-lg' : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Grid de Parceiros Corrigido */}
      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 md:gap-6">
        {filteredPartners.map((partner) => (
          <div 
            key={partner.id}
            className="group bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 hover:border-primary/40 transition-all shadow-sm hover:shadow-2xl flex flex-col gap-5 md:gap-6"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-4 min-w-0">
                {/* Ícone Quadrado Garantido */}
                <div className={`w-14 h-14 md:w-16 md:h-16 aspect-square shrink-0 ${partner.color} rounded-2xl flex items-center justify-center text-white shadow-lg transition-transform group-hover:scale-105`}>
                  <Building2 className="w-7 h-7 md:w-8 md:h-8" />
                </div>
                <div className="truncate text-left">
                  <h3 className="text-lg md:text-xl font-bold text-text-base tracking-tight leading-tight truncate">
                    {partner.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <MapPin size={12} className="text-primary shrink-0" />
                    <span className="text-xs font-medium text-text-muted truncate">{partner.city}</span>
                  </div>
                </div>
              </div>
              <button className="text-text-muted hover:text-primary p-2 shrink-0"><MoreVertical size={20} /></button>
            </div>

            <p className="text-xs md:text-sm text-text-muted leading-relaxed font-medium line-clamp-2 min-h-[2.5rem]">
              {partner.description}
            </p>

            <div className="bg-page/50 rounded-2xl p-4 flex justify-between items-center border border-border/50">
               <div className="flex flex-col">
                  <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">Brindes</span>
                  <span className="text-base md:text-lg font-black text-primary">{partner.giftsCount}</span>
               </div>
               <div className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${
                    partner.status === 'Ativo' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                }`}>
                    {partner.status}
                </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-border/30 mt-auto">
              <div className="flex items-center gap-3 text-xs md:text-sm font-semibold text-text-muted truncate">
                <Mail size={14} className="text-primary/70 shrink-0" /> {partner.email}
              </div>
              <div className="flex items-center gap-3 text-xs md:text-sm font-semibold text-text-muted truncate">
                <Globe size={14} className="text-primary/70 shrink-0" /> {partner.website}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
