import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Combobox } from './Combobox'

interface PaginationControlProps {
  total: number
  page: number
  limit: number
  onPageChange: (newPage: number) => void
  onLimitChange?: (newLimit: number) => void
  pageSizeOptions?: number[]
}

export function PaginationControl({
  total,
  page,
  limit,
  onPageChange,
  onLimitChange,
  pageSizeOptions = [10, 20, 50],
}: PaginationControlProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const startItem = total === 0 ? 0 : (page - 1) * limit + 1
  const endItem = Math.min(total, page * limit)

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-border/60 px-6 py-4 bg-card/20 text-text-base">
      <div className="flex items-center gap-4 text-xs text-text-muted font-normal">
        <span>
          Mostrando <strong className="font-semibold text-text-base">{startItem}</strong> a{' '}
          <strong className="font-semibold text-text-base">{endItem}</strong> de{' '}
          <strong className="font-semibold text-text-base">{total}</strong> registros
        </span>

        {onLimitChange && (
          <div className="flex items-center gap-2">
            <span>Por página:</span>
            <div className="w-24">
              <Combobox
                size="sm"
                clearable={false}
                value={String(limit)}
                onChange={(value) => value && onLimitChange(Number(value))}
                options={pageSizeOptions.map((option) => ({
                  value: String(option),
                  label: String(option),
                }))}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="flex items-center justify-center size-9 rounded-xl border border-border bg-card/50 text-text-base hover:bg-primary/10 hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          aria-label="Página anterior"
        >
          <ChevronLeft size={18} />
        </button>

        <span className="text-xs font-normal px-3 text-text-muted">
          Página <span className="font-semibold text-text-base">{page}</span> de{' '}
          <span className="font-semibold text-text-base">{totalPages}</span>
        </span>

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="flex items-center justify-center size-9 rounded-xl border border-border bg-card/50 text-text-base hover:bg-primary/10 hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          aria-label="Próxima página"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  )
}
