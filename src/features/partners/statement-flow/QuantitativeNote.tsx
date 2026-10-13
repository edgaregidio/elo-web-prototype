import { formatQuantitativeCount } from '../../vouchers/voucher-value'

/**
 * "+ Q quantitativos" ao lado da contagem do extrato, na cor do selo (PP-95).
 * Fora da contagem e do valor; nada aparece com Q = 0.
 */
export function QuantitativeNote({ count, className = '' }: { count: number; className?: string }) {
  const label = formatQuantitativeCount(count)
  if (!label) return null
  return (
    <span className={`block text-[11px] font-black text-quantitative ${className}`}>+ {label}</span>
  )
}
