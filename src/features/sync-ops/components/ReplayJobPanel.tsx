import { ApiError } from '../../../lib/api/api-error'
import { normalizeError } from '../../../lib/errors'
import { useReplayJob } from '../hooks/use-replay-job'
import type { ReplayAccepted, ReplayJobStatus } from '../types/sync-ops.types'

const STATUS_LABEL: Record<ReplayJobStatus, string> = {
  running: 'Em andamento',
  succeeded: 'Concluído',
  failed: 'Falhou',
  orphaned: 'Interrompido',
}

interface ReplayJobPanelProps {
  accepted: ReplayAccepted
  resourceLabel: string
  onNew: () => void
}

function Count({ id, label, value }: { id: string; label: string; value: string | number }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-border p-4">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
        {label}
      </span>
      <span data-testid={`count-${id}`} className="text-2xl font-bold text-text-base">
        {value}
      </span>
    </div>
  )
}

/**
 * O andamento de um reenvio aceito (R2.11), consultado a cada 10 s até o job
 * terminar. Um 503 no meio vira aviso sem apagar a última leitura; um 404
 * (job fora do histórico do gav-tse) para a consulta.
 */
export function ReplayJobPanel({ accepted, resourceLabel, onNew }: ReplayJobPanelProps) {
  const query = useReplayJob(accepted.jobId)
  const job = query.data
  const error = query.error
  const errorMessage = error ? normalizeError(error).message : null
  const gone = error instanceof ApiError && error.status === 404
  const outsideLedger = Math.max(0, accepted.requested - accepted.estimated)

  return (
    <section
      data-testid="replay-job-panel"
      aria-live="polite"
      className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tighter text-text-base">
            Reenvio de {resourceLabel}
          </h2>
          <p className="font-mono text-xs text-text-muted">{accepted.jobId}</p>
        </div>
        <span className="rounded-full border border-border px-4 py-1 text-sm font-semibold text-text-base">
          {job ? STATUS_LABEL[job.status] : gone ? 'Desconhecido' : 'Consultando…'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Count id="requested" label="Pedidas" value={accepted.requested} />
        <Count id="estimated" label="No ledger do gav-tse" value={accepted.estimated} />
        <Count id="outside-ledger" label="Fora do ledger" value={outsideLedger} />
        <Count
          id="processed"
          label="Processadas"
          value={job ? `${job.processed} / ${job.total ?? '—'}` : '—'}
        />
        <Count id="emitted" label="Reemitidas" value={job ? job.emitted : '—'} />
        <Count id="skipped" label="Puladas" value={job ? job.skipped : '—'} />
      </div>

      <p className="text-xs text-text-muted">
        Fora do ledger: chaves que o gav-tse nunca viu (não são reemitidas). Puladas: sumiram do TSE
        ou estão fora do escopo atual.
      </p>

      {job?.error && (
        <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700">
          Erro no gav-tse: {job.error}
        </p>
      )}
      {job?.status === 'orphaned' && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
          O gav-tse reiniciou no meio do reenvio e ele não terminou: reenvie se precisar do
          restante.
        </p>
      )}
      {errorMessage && (
        <p
          role={job ? 'status' : 'alert'}
          className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800"
        >
          {errorMessage}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onNew}
          className="rounded-2xl border border-border px-5 py-3 text-sm font-bold text-text-base"
        >
          Novo reenvio
        </button>
      </div>
    </section>
  )
}
