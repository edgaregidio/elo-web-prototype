import type { SyncPolicyStatusResponse } from '../types/sync-policy.types'
import { POLICY_PUSH_WATCH_LIMIT_MS, type PolicyPushWatch } from '../hooks/use-sync-policy-status'

const PUSH_TEXT: Record<SyncPolicyStatusResponse['push']['status'], string> = {
  NEVER_PUBLISHED: 'nenhuma política publicada ainda',
  PENDING: 'enviando ao gav-tse',
  CONFIRMED: 'aceita pelo gav-tse',
  UNCONFIRMED: 'aceita, mas o gav-tse não confirmou a releitura',
  REJECTED: 'recusada pelo gav-tse',
}

/**
 * O push da política: publicada aqui × em vigor lá (PP-345, R3.6 e R3.9).
 * `watch` é a versão que uma escrita desta tela espera ver confirmada.
 */
export function PolicyPushStatus({
  status,
  failed,
  watch,
  now,
}: {
  status: SyncPolicyStatusResponse | undefined
  failed: boolean
  watch: PolicyPushWatch | null
  now: number
}) {
  if (!status) {
    return (
      <p className="text-sm font-semibold text-text-muted">
        {failed ? 'Não foi possível ler o status do envio da política.' : 'Lendo o status...'}
      </p>
    )
  }
  const { push, remote } = status
  // Só a versão acompanhada (ou uma anterior a ela ainda à vista): um PENDING
  // de uma versão MAIS NOVA é de outra escrita, não da nossa.
  const waiting =
    watch !== null &&
    ((push.version ?? 0) < watch.version ||
      (push.version === watch.version && push.status === 'PENDING'))
  const gaveUp = waiting && now - watch!.since >= POLICY_PUSH_WATCH_LIMIT_MS

  const inForce = !remote.reachable
    ? 'gav-tse não respondeu à leitura'
    : remote.present === false
      ? 'nenhuma política em vigor lá'
      : remote.version !== null
        ? `em vigor v${remote.version}${remote.appliedAt ? ' (aplicada)' : ''}`
        : 'versão em vigor ilegível'

  return (
    <div className="space-y-1 text-sm">
      <p className="font-semibold text-text-base">
        {push.version !== null ? `Publicada v${push.version}` : 'Nada publicado'} ·{' '}
        {PUSH_TEXT[push.status]} · {inForce}
      </p>
      {push.status === 'REJECTED' && push.error && (
        <p className="text-xs font-medium text-red-500">
          O gav-tse recusou esta versão. Detalhe técnico para o suporte: {push.error}
        </p>
      )}
      {waiting && !gaveUp && (
        <p role="status" className="text-xs font-medium text-text-muted">
          Acompanhando o envio da versão {watch!.version}...
        </p>
      )}
      {gaveUp && (
        <p role="status" className="text-xs font-medium text-amber-700 dark:text-amber-300">
          A versão {watch!.version} ainda está pendente. Se continuar assim, veja o runbook (“Ativar
          empresas e unidades”) ou chame o suporte.
        </p>
      )}
    </div>
  )
}
