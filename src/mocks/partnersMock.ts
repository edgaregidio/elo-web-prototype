// partnersMock.ts
export interface GiftIssue {
  giver: string;
  date: string;
  receiver: string;
  expiration: string;
}

export interface MonthlyGift {
  month: string;
  issued: number;
  items: GiftIssue[];
}

export interface Partner {
  id: number;
  name: string;
  description: string;
  email: string;
  phone: string;
  city: string;
  status: 'Ativo' | 'Inativo';
  website: string;
  giftsCount: number;
  color: string;
  managerName: string;
  issuingRoom: string;
  monthlyGifts: MonthlyGift[];
}

export const MOCK_PARTNERS: Partner[] = [
  {
    id: 1,
    name: 'Residencial Salinas',
    description: 'Resort de luxo focado em experiências familiares e lazer completo.',
    email: 'contato@salinas.com.br',
    phone: '(62) 9999-9999',
    city: 'Salinópolis',
    status: 'Ativo',
    website: 'www.salinas.com.br',
    giftsCount: 124,
    color: 'bg-blue-500',
    managerName: 'Ricardo Santos',
    issuingRoom: 'Sala de Vendas A1',
    monthlyGifts: [
      { 
        month: 'Janeiro', 
        issued: 45, 
        items: [{ giver: 'João', date: '2026-01-10', receiver: 'Carlos Silva', expiration: '2026-02-10' }] 
      }
    ]
  },
  {
    id: 2,
    name: 'Porto Alto Resort',
    description: 'Localização privilegiada com vista para o mar e serviços exclusivos.',
    email: 'adm@portoalto.com',
    phone: '(62) 8888-8888',
    city: 'Porto de Galinhas',
    status: 'Ativo',
    website: 'www.portoalto.com',
    giftsCount: 89,
    color: 'bg-primary',
    managerName: 'Amanda Costa',
    issuingRoom: 'Sala VIP Porto',
    monthlyGifts: []
  },
  {
    id: 3,
    name: 'Eco Park Hotel',
    description: 'Sustentabilidade e contato direto com a natureza em Goiânia.',
    email: 'financeiro@ecopark.com',
    phone: '(62) 7777-7777',
    city: 'Goiânia',
    status: 'Inativo',
    website: 'www.ecopark.com',
    giftsCount: 12,
    color: 'bg-orange-500',
    managerName: 'Marcos Vinícius',
    issuingRoom: 'Sala Regional GO',
    monthlyGifts: []
  },
  {
    id: 4,
    name: 'Gav Resorts Premium',
    description: 'Sede administrativa e central de distribuição de alto padrão.',
    email: 'premium@gav.com',
    phone: '(62) 3333-3333',
    city: 'Goiânia',
    status: 'Ativo',
    website: 'www.gavresorts.com.br',
    giftsCount: 450,
    color: 'bg-green-500',
    managerName: 'Sede Administrativa',
    issuingRoom: 'Central Gav',
    monthlyGifts: []
  }
];