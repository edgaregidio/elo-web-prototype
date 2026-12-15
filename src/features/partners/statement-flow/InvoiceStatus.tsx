import type { StatementStatus } from '../../statements/types/statement.types'

export function InvoiceStatus({ status }: { status: StatementStatus }) {
  let label: string
  let colorClass: string

  switch (status) {
    case 'PAID':
      label = 'Pago'
      colorClass = 'bg-green-500/10 text-green-500'
      break
    case 'APPROVED':
      label = 'Aprovado'
      colorClass = 'bg-emerald-500/10 text-emerald-600'
      break
    case 'SUBMITTED':
    case 'IN_REVIEW':
      label = 'Em Análise'
      colorClass = 'bg-blue-500/10 text-blue-500'
      break
    case 'REJECTED':
      label = 'Rejeitado'
      colorClass = 'bg-red-500/10 text-red-500'
      break
    case 'PENDING_ATTACHMENT':
      label = 'Pendente NF'
      colorClass = 'bg-amber-500/10 text-amber-500'
      break
    case 'OPEN':
      label = 'Em Aberto'
      colorClass = 'bg-slate-500/10 text-slate-500'
      break
    default:
      label = 'Fatura fechada'
      colorClass = 'bg-orange-500/10 text-orange-500'
      break
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider ${colorClass}`}
    >
      {label}
    </span>
  )
}
