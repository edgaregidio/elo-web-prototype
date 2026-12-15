import { formatQuantitativeCount } from '../../vouchers/voucher-value'

/**
 * "+ Q quantitativos" ao lado da contagem do extrato, na cor do selo (PP-95).
 * Fora da contagem e do valor; nada aparece com Q = 0.
 */
export function QuantitativeNote({ count, className = '' }: { count: number; className?: string }) {
  const label = formatQuantitativeCount(count)
  if (!label) return null
  // Uma frase só para o leitor de tela, " (+ 1 quantitativo)", lida junto do
  // número; o texto visível fica fora dele (review da PR #140).
  return (
    <>
      <span className="sr-only"> (+ {label})</span>
      <span
        aria-hidden="true"
        className={`block text-[11px] font-semibold text-quantitative ${className}`}
      >
        + {label}
      </span>
    </>
  )
}
