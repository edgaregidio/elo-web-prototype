import { useQuery } from '@tanstack/react-query'
import { RefreshCw, X } from 'lucide-react'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { useFocusTrap } from '../../../hooks/use-focus-trap'
import { formatDateTime } from '../../../lib/format'
import { formatPeriodLabel } from '../../../lib/period'
import { queryKeys } from '../../../lib/query/query-keys'
import { listStatementWindowHistory } from '../api/statement-windows-api'
import { historyChangeLabel } from '../statement-windows'

/** O histórico cabe numa página: trocas de dia são exceção, não rotina. */
const HISTORY_PAGE_SIZE = 200

interface ClosingWindowHistoryDrawerProps {
  establishmentId: string
  establishmentName: string
  onClose: () => void
}

/**
 * Gaveta lateral com as trocas do dia de fechamento de um parceiro — as feitas
 * na tela de janelas e as feitas pela página do parceiro (PP-138). A trilha é
 * eventualmente consistente, então há "Atualizar" em vez de supor a linha nova.
 */
export function ClosingWindowHistoryDrawer({
  establishmentId,
  establishmentName,
  onClose,
}: ClosingWindowHistoryDrawerProps) {
  const dialogRef = useFocusTrap(true)
  useEscapeKey(onClose, true)

  const query = useQuery({
    queryKey: queryKeys.statementWindows.history(establishmentId),
    queryFn: () => listStatementWindowHistory(establishmentId, { limit: HISTORY_PAGE_SIZE }),
  })
  const entries = query.data?.items ?? []

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Histórico do dia de fechamento — ${establishmentName}`}
        className="h-full w-full max-w-md overflow-y-auto bg-card border-l border-border p-6 shadow-2xl animate-in slide-in-from-right-8 duration-200"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h3 className="text-lg font-black tracking-tight text-text-base">
              {establishmentName}
            </h3>
            <p className="text-sm text-text-muted font-medium">Histórico do dia de fechamento</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              aria-label="Atualizar histórico"
              className="size-9 rounded-xl bg-page border border-border flex items-center justify-center text-text-muted hover:text-text-base transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="size-9 rounded-xl bg-page border border-border flex items-center justify-center text-text-muted hover:text-text-base transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {query.isPending ? (
          <p className="text-sm font-bold text-text-muted">Carregando histórico...</p>
        ) : query.isError ? (
          <div className="rounded-2xl border border-red-400/60 bg-red-400/10 p-4 text-sm font-bold text-text-base">
            Não foi possível carregar o histórico.
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="ml-2 text-primary underline cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : entries.length === 0 ? (
          <p className="text-sm font-bold text-text-muted">
            O dia de fechamento deste parceiro nunca foi alterado.
          </p>
        ) : (
          <ol className="space-y-3">
            {entries.map((entry) => (
              <li
                key={`${entry.changedAt}-${entry.change}-${entry.effectiveFrom}`}
                className="rounded-2xl border border-border/70 bg-page/40 p-4 space-y-1"
              >
                <p className="text-sm font-black text-text-base">
                  {entry.change === 'SCHEDULE_CANCELLED'
                    ? 'Troca agendada cancelada'
                    : historyChangeLabel(entry)}
                </p>
                <p className="text-xs font-medium text-text-muted">
                  {entry.change === 'SCHEDULE_CANCELLED'
                    ? `${historyChangeLabel(entry)} · desde ${formatPeriodLabel(entry.effectiveFrom)}`
                    : `A partir de ${formatPeriodLabel(entry.effectiveFrom)}`}
                </p>
                <p className="text-xs font-medium text-text-muted">
                  {formatDateTime(entry.changedAt)} · {entry.changedBy.name ?? 'Conta removida'}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}
