export interface ChartDataPoint {
  label: string
  vouchers: number
  repayment: number
}

export interface PartnerSummary {
  name: string
  scannedCount: number
  totalRepayment: number
}

const now = new Date()
const currentDay = now.getDate()
const currentMonth = now.getMonth()
const currentYear = now.getFullYear()

const monthNames = [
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
const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab']

export const MOCK_DASHBOARD_DATA = {
  stats: {
    partners: 324,
    vouchersIssued: 1240,
    usageRate: '76.7%',
    economyGenerated: 12500,
    totalRepayment: 8400.5,
  },
  partnersList: [
    { name: 'Restaurante da Vovó', scannedCount: 142, totalRepayment: 2840.0 },
    { name: 'Porto Alto Resort', scannedCount: 98, totalRepayment: 1960.0 },
    { name: 'Beach Club Prime', scannedCount: 64, totalRepayment: 1280.0 },
    { name: 'Eco Park Hotel', scannedCount: 45, totalRepayment: 900.0 },
    { name: 'Pizzaria Bella Italia', scannedCount: 38, totalRepayment: 760.0 },
  ] as PartnerSummary[],
  charts: {
    diario: Array.from({ length: 24 }, (_, i) => ({
      label: `${i.toString().padStart(2, '0')}h`,
      vouchers: Math.floor(Math.random() * 20),
      repayment: Math.random() * 300,
    })),
    semanal: Array.from({ length: 7 }, (_, i) => {
      const d = new Date()
      d.setDate(d.getDate() - (6 - i))
      return {
        label: dayNames[d.getDay()],
        vouchers: Math.floor(Math.random() * 150) + 50,
        repayment: Math.random() * 2000,
      }
    }),
    mensal: Array.from({ length: currentDay }, (_, i) => ({
      label: `${(i + 1).toString().padStart(2, '0')}/${(currentMonth + 1).toString().padStart(2, '0')}/${currentYear}`,
      vouchers: Math.floor(Math.random() * 100) + 20,
      repayment: Math.random() * 1500,
    })),
    anual: Array.from({ length: currentMonth + 1 }, (_, i) => ({
      label: monthNames[i],
      vouchers: Math.floor(Math.random() * 2000) + 500,
      repayment: Math.random() * 25000,
    })),
  },
}
