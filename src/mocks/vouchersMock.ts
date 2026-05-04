export type GiftType = 
  | 'Almoço' 
  | 'Jantar VIP' 
  | 'Day Pass' 
  | 'Espumante Cortesia' 
  | 'R$ 25,00' 
  | 'R$ 50,00' 
  | 'R$ 75,00' 
  | 'R$ 100,00'
  | 'R$ 200,00';

export interface Voucher {
  code: string;
  customerName: string;
  status: 'valid' | 'used' | 'expired';
  location: string;
  issuingRoom: string;
  managerName: string;
  issueDateTime: string;
  expirationDate: string;
  usedDateTime?: string;
  benefit: GiftType;
  usedBy?: string;
}

export const MOCK_VOUCHERS: Voucher[] = [
  {
    code: '1',
    customerName: 'Edgar Egidio',
    status: 'valid',
    location: 'Restaurante da Vovó',
    issuingRoom: 'Sala de Vendas A1',
    managerName: 'Ricardo Santos',
    issueDateTime: '01/05/2026 14:30',
    expirationDate: '03/05/2026 14:30',
    benefit: 'R$ 100,00'
  },
  {
    code: '2',
    customerName: 'Marcos Oliveira',
    status: 'used',
    location: 'Porto Alto Resort',
    issuingRoom: 'Sala VIP Porto',
    managerName: 'Amanda Costa',
    issueDateTime: '28/04/2026 10:00',
    expirationDate: '30/04/2026 10:00',
    usedDateTime: '29/04/2026 12:45',
    benefit: 'Almoço',
    usedBy: 'Ricardo Pereira'
  },
  {
    code: '3',
    customerName: 'Ana Julia',
    status: 'expired',
    location: 'Eco Park Hotel',
    issuingRoom: 'Sala Regional GO',
    managerName: 'Marcos Vinícius',
    issueDateTime: '10/01/2025 09:00',
    expirationDate: '12/01/2025 09:00',
    benefit: 'R$ 50,00'
  },
  {
    code: '4',
    customerName: 'Cláudio Ferreira',
    status: 'valid',
    location: 'Beach Club Prime',
    issuingRoom: 'Sala Litoral',
    managerName: 'Fernanda Lima',
    issueDateTime: '01/05/2026 16:00',
    expirationDate: '03/05/2026 16:00',
    benefit: 'Jantar VIP'
  },
  {
    code: '5',
    customerName: 'Beatriz Soares',
    status: 'valid',
    location: 'GAV Resorts Unidade 2',
    issuingRoom: 'Sala de Vendas B3',
    managerName: 'Ricardo Santos',
    issueDateTime: '01/05/2026 11:00',
    expirationDate: '03/05/2026 11:00',
    benefit: 'Day Pass'
  }
];