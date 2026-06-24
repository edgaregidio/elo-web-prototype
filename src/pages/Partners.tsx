import { useState, useMemo } from 'react';
import {
  Search,
  MoreVertical,
  Mail,
  Globe,
  Building2,
  MapPin,
  Gift,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MOCK_PARTNERS } from '../mocks/partnersMock';

type PartnerStatus = 'Todos' | 'Ativo' | 'Inativo';

export function Partners() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<PartnerStatus>('Ativo');

  const handleOpenPartner = (partnerId: number) => {
    navigate(`/partners/${partnerId}`);
  };

  const filteredPartners = useMemo(() => {
    const normalize = (text: string) =>
      text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    const normalizedSearch = normalize(searchTerm);

    return MOCK_PARTNERS
      .filter((partner) => {
        const matchesStatus = statusFilter === 'Todos' || partner.status === statusFilter;
        const matchesSearch =
          normalizedSearch === '' ||
          normalize(partner.name).includes(normalizedSearch) ||
          normalize(partner.city).includes(normalizedSearch);

        return matchesStatus && matchesSearch;
      })
      .sort((a, b) => {
        if (a.status === 'Ativo' && b.status !== 'Ativo') return -1;
        if (a.status !== 'Ativo' && b.status === 'Ativo') return 1;
        return a.name.localeCompare(b.name);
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
            className="w-full bg-card/50 backdrop-blur-md border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary transition-all text-sm font-medium text-text-base placeholder:text-text-muted"
          />
        </div>

        <div className="flex items-center justify-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl backdrop-blur-md overflow-x-auto">
          {(['Todos', 'Ativo', 'Inativo'] as PartnerStatus[]).map((filter) => (
            <button
              key={filter}
              onClick={() => setStatusFilter(filter)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                statusFilter === filter ? 'bg-primary text-white shadow-lg' : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      {/* Lista / Tabela de Parceiros */}
      <div className="overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card/40 backdrop-blur-xl shadow-sm">
        <div className="flex flex-col md:hidden divide-y divide-border/60">
          {filteredPartners.map((partner) => (
            <div
              key={partner.id}
              role="button"
              tabIndex={0}
              onClick={() => handleOpenPartner(partner.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') handleOpenPartner(partner.id);
              }}
              className="group p-4 hover:bg-primary/5 transition-colors cursor-pointer focus:outline-none focus:bg-primary/5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className={`w-12 h-12 aspect-square shrink-0 ${partner.color} rounded-2xl flex items-center justify-center text-white shadow-lg transition-transform group-hover:scale-105`}>
                    <Building2 className="w-6 h-6" />
                  </div>

                  <div className="min-w-0 text-left">
                    <h3 className="text-base font-black text-text-base tracking-tight leading-tight truncate">
                      {partner.name}
                    </h3>
                    <div className="flex items-center gap-2 mt-1">
                      <MapPin size={12} className="text-primary shrink-0" />
                      <span className="text-xs font-medium text-text-muted truncate">{partner.city}</span>
                    </div>
                  </div>
                </div>

                <button
                  className="text-text-muted hover:text-primary p-2 shrink-0"
                  onClick={(event) => event.stopPropagation()}
                >
                  <MoreVertical size={20} />
                </button>
              </div>

              <p className="text-xs text-text-muted leading-relaxed font-medium line-clamp-2 mt-4">
                {partner.description}
              </p>

              <div className="grid grid-cols-2 gap-3 mt-4">
                <div className="bg-page/50 rounded-2xl p-3 border border-border/50">
                  <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">Brindes</span>
                  <div className="flex items-center gap-2 text-base font-black text-primary mt-1">
                    <Gift size={14} />
                    {partner.giftsCount}
                  </div>
                </div>

                <div className="bg-page/50 rounded-2xl p-3 border border-border/50">
                  <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">Status</span>
                  <div className={`inline-flex mt-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${
                    partner.status === 'Ativo' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                  }`}>
                    {partner.status}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-4 mt-4 border-t border-border/30">
                <div className="flex items-center gap-3 text-xs font-semibold text-text-muted truncate">
                  <Mail size={14} className="text-primary/70 shrink-0" /> {partner.email}
                </div>
                <div className="flex items-center gap-3 text-xs font-semibold text-text-muted truncate">
                  <Globe size={14} className="text-primary/70 shrink-0" /> {partner.website}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead className="bg-page/60 border-b border-border">
              <tr>
                <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted">Empreendimento</th>
                <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted">Descrição</th>
                <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted">Contato</th>
                <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">Brindes</th>
                <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">Status</th>
                <th className="px-4 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">Ações</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border/60">
              {filteredPartners.map((partner) => (
                <tr
                  key={partner.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenPartner(partner.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') handleOpenPartner(partner.id);
                  }}
                  className="group hover:bg-primary/5 transition-colors cursor-pointer focus:outline-none focus:bg-primary/5"
                >
                  <td className="px-6 py-5 align-middle">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className={`w-12 h-12 lg:w-14 lg:h-14 aspect-square shrink-0 ${partner.color} rounded-2xl flex items-center justify-center text-white shadow-lg transition-transform group-hover:scale-105`}>
                        <Building2 className="w-6 h-6 lg:w-7 lg:h-7" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm lg:text-base font-black text-text-base tracking-tight truncate max-w-[220px]">
                          {partner.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-1">
                          <MapPin size={12} className="text-primary shrink-0" />
                          <span className="text-xs font-medium text-text-muted truncate max-w-[180px]">{partner.city}</span>
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-6 py-5 align-middle">
                    <p className="text-xs lg:text-sm text-text-muted leading-relaxed font-medium line-clamp-2 max-w-[280px]">
                      {partner.description}
                    </p>
                  </td>

                  <td className="px-6 py-5 align-middle">
                    <div className="space-y-2">
                      <div className="flex items-center gap-3 text-xs lg:text-sm font-semibold text-text-muted truncate max-w-[240px]">
                        <Mail size={14} className="text-primary/70 shrink-0" /> {partner.email}
                      </div>
                      <div className="flex items-center gap-3 text-xs lg:text-sm font-semibold text-text-muted truncate max-w-[240px]">
                        <Globe size={14} className="text-primary/70 shrink-0" /> {partner.website}
                      </div>
                    </div>
                  </td>

                  <td className="px-6 py-5 align-middle text-center">
                    <span className="inline-flex items-center justify-center gap-2 rounded-2xl bg-page/60 border border-border/50 px-4 py-2 text-sm lg:text-base font-black text-primary">
                      <Gift size={15} />
                      {partner.giftsCount}
                    </span>
                  </td>

                  <td className="px-6 py-5 align-middle text-center">
                    <span className={`inline-flex px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${
                      partner.status === 'Ativo' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                    }`}>
                      {partner.status}
                    </span>
                  </td>

                  <td className="px-4 py-5 align-middle text-right">
                    <button
                      className="text-text-muted hover:text-primary p-2 shrink-0"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <MoreVertical size={20} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredPartners.length === 0 && (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-bold text-text-base">Nenhum parceiro encontrado.</p>
            <p className="text-xs text-text-muted mt-1">Tente alterar a busca ou o filtro de status.</p>
          </div>
        )}
      </div>
    </div>
  );
}
