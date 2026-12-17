import { useState } from 'react'
import { Switch } from '../../../components/common/Switch'
import type { BusinessUnit, Company, SyncPolicyRow } from '../../companies/types/company.types'
import { POLICY_STATUS_LABELS, policyDiff } from '../policy-diff'
import { formatSyncFrom, isOfferableSyncFrom, fromSyncFromInstant } from '../sync-from'
import { useWriteSyncPolicy } from '../hooks/use-write-sync-policy'
import {
  SYNC_POLICY_STATUSES,
  type SyncPolicyStatus,
  type WriteSyncPolicyBody,
} from '../types/sync-policy.types'
import { InheritanceNote } from './InheritanceNote'
import { SyncFromPicker } from './SyncFromPicker'

type EditorTarget =
  { kind: 'company'; company: Company } | { kind: 'unit'; unit: BusinessUnit; company: Company }

interface FormState {
  status: SyncPolicyStatus
  syncVouchers: boolean
  sendIssuedEmail: boolean
  syncFrom: string | null
}

function initialForm(row: SyncPolicyRow | null): FormState {
  const status = SYNC_POLICY_STATUSES.includes(row?.status as SyncPolicyStatus)
    ? (row!.status as SyncPolicyStatus)
    : 'INACTIVE'
  return {
    status,
    syncVouchers: row?.syncVouchers ?? false,
    sendIssuedEmail: row?.sendIssuedEmail ?? false,
    syncFrom: row?.syncFrom ?? null,
  }
}

function toBody(form: FormState): WriteSyncPolicyBody {
  const body: WriteSyncPolicyBody = {
    status: form.status,
    syncVouchers: form.syncVouchers,
    sendIssuedEmail: form.sendIssuedEmail,
  }
  // Unidade sem data = herda: a CHAVE fica de fora (nunca `null`).
  if (form.syncFrom) body.syncFrom = form.syncFrom
  return body
}

/**
 * O que a tela consegue recusar ANTES do envio — as recusas de estado que o
 * servidor também faria (422/409), com a explicação do porquê.
 */
function blockingProblem(target: EditorTarget, form: FormState, now: Date): string | null {
  const syncs = form.status === 'ACTIVE' && form.syncVouchers
  if (form.syncFrom) {
    const { date, nonMidnight } = fromSyncFromInstant(form.syncFrom)
    if (!nonMidnight && !isOfferableSyncFrom(date, now)) {
      return 'A data de início não pode ser depois de hoje.'
    }
  }
  if (target.kind === 'company') {
    if (syncs && !form.syncFrom) {
      return 'Informe a data de início: sem ela o gav-tse sincronizaria a base inteira da empresa, desde o começo.'
    }
    return null
  }
  if (form.status === 'ACTIVE' && !target.unit.activatable) {
    return 'Esta unidade não está ativa no TSE e não pode sincronizar. Ative-a lá primeiro.'
  }
  if (syncs && !target.company.scopeEntry.included) {
    return 'A empresa desta unidade precisa sincronizar antes (política ativa, com vouchers e data de início).'
  }
  return null
}

/**
 * Editor da política de UMA empresa ou unidade (PP-345, R3.3–R3.6), sem
 * estado de rota: a árvore `/estrutura` (PP-107) pode reaproveitá-lo.
 *
 * Fluxo: editar → "Revisar alterações" (o diff campo a campo) → "Confirmar e
 * salvar" → PUT. Erros da API aparecem NO formulário; o status do envio
 * aparece na faixa do topo da página.
 *
 * `readOnly`: os valores em lista, sem campos nem botões, com o motivo.
 */
export function SyncPolicyEditor({
  target,
  readOnly,
  readOnlyReason,
  now,
  embedded = false,
  onClose,
}: {
  target: EditorTarget
  readOnly?: boolean
  readOnlyReason?: string
  now: Date
  /** Quando embutido direto numa linha de unidade, dispensa borda/card extra. */
  embedded?: boolean
  onClose?: () => void
}) {
  const row = target.kind === 'company' ? target.company.policyRow : target.unit.policyRow
  const [form, setForm] = useState<FormState>(() => initialForm(row))
  const [reviewing, setReviewing] = useState(false)
  const write = useWriteSyncPolicy(
    target.kind === 'company'
      ? { kind: 'company', id: target.company.id }
      : { kind: 'unit', id: target.unit.id },
  )
  const name = target.kind === 'company' ? target.company.name : target.unit.name
  const scope = target.kind

  const containerClass = embedded
    ? 'space-y-4'
    : 'rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-4'

  if (readOnly) {
    return (
      <section aria-label={`Política de ${name}`} className={containerClass}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-text-muted">Situação</dt>
            <dd className="mt-0.5 text-sm font-medium text-text-base">
              {row ? (POLICY_STATUS_LABELS[row.status] ?? row.status) : 'não configurada'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-text-muted">Sincronizar vouchers</dt>
            <dd className="mt-0.5 text-sm font-medium text-text-base">
              {row ? (row.syncVouchers ? 'Sim' : 'Não') : '—'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-text-muted">Enviar e-mail na emissão</dt>
            <dd className="mt-0.5 text-sm font-medium text-text-base">
              {row ? (row.sendIssuedEmail ? 'Sim' : 'Não') : '—'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-text-muted">Sincronizar a partir de</dt>
            <dd className="mt-0.5 text-sm font-medium text-text-base">
              {row?.syncFrom
                ? formatSyncFrom(row.syncFrom)
                : scope === 'unit'
                  ? 'herda da empresa'
                  : '—'}
            </dd>
          </div>
        </dl>
        {target.kind === 'unit' && <InheritanceNote unit={target.unit} company={target.company} />}
        <p role="note" className="text-xs font-medium text-text-muted">
          Somente leitura{readOnlyReason ? `: ${readOnlyReason}` : '.'}
        </p>
      </section>
    )
  }

  const body = toBody(form)
  const problem = blockingProblem(target, form, now)
  const changes = policyDiff(row, body, scope)
  const busy = write.isPending
  const update = (patch: Partial<FormState>) => {
    setReviewing(false)
    setForm((current) => ({ ...current, ...patch }))
  }

  return (
    <section aria-label={`Política de ${name}`} className={containerClass}>
      {target.kind === 'unit' && <InheritanceNote unit={target.unit} company={target.company} />}

      <fieldset className="grid w-full min-w-0 gap-3 md:grid-cols-3 md:items-end" disabled={busy}>
        <label className="block space-y-1.5 text-sm font-medium text-text-base">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            Situação
          </span>
          <select
            value={form.status}
            onChange={(event) => update({ status: event.target.value as SyncPolicyStatus })}
            className="h-10 w-full rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
          >
            {SYNC_POLICY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {POLICY_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <div
          className={`flex h-10 items-center justify-between rounded-xl border border-border px-3.5 ${
            embedded ? 'bg-surface' : 'bg-card/50'
          }`}
        >
          <Switch
            checked={form.syncVouchers}
            onChange={(value) => update({ syncVouchers: value })}
            label={<span className="text-xs font-semibold text-text-base">Sincronizar vouchers</span>}
          />
        </div>
        <div
          className={`flex h-10 items-center justify-between rounded-xl border border-border px-3.5 ${
            embedded ? 'bg-surface' : 'bg-card/50'
          }`}
        >
          <Switch
            checked={form.sendIssuedEmail}
            onChange={(value) => update({ sendIssuedEmail: value })}
            label={
              <span className="text-xs font-semibold text-text-base">Enviar e-mail na emissão</span>
            }
          />
        </div>
      </fieldset>

      <SyncFromPicker
        value={form.syncFrom}
        onChange={(syncFrom) => update({ syncFrom })}
        now={now}
        inheritFrom={
          target.kind === 'unit' ? (target.company.policyRow?.syncFrom ?? null) : undefined
        }
        disabled={busy}
      />

      {problem && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-300"
        >
          {problem}
        </p>
      )}
      {write.error && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-300"
        >
          {write.error}
        </p>
      )}

      {reviewing && (
        <div
          role="region"
          aria-label="Revisão das alterações"
          className="rounded-xl border border-primary/30 bg-primary/[0.05] p-3.5 text-xs space-y-1.5"
        >
          {changes.length === 0 ? (
            <p className="font-medium text-text-muted">Nada mudou em relação ao gravado.</p>
          ) : (
            <ul className="space-y-1">
              {changes.map((change) => (
                <li key={change.field} className="text-text-base">
                  <span className="font-semibold">{change.label}:</span> {change.from} → {change.to}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-3.5 sm:flex-row sm:items-center sm:justify-end">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="w-full cursor-pointer rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-text-base transition-colors hover:bg-card/80 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
          >
            Fechar
          </button>
        )}
        {!reviewing ? (
          <button
            type="button"
            onClick={() => setReviewing(true)}
            disabled={busy || problem !== null}
            className="w-full cursor-pointer rounded-xl border border-primary/35 bg-primary/10 px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
          >
            Revisar alterações
          </button>
        ) : (
          <button
            type="button"
            onClick={() => write.mutate(body, { onSuccess: () => setReviewing(false) })}
            disabled={busy || problem !== null || changes.length === 0}
            className="w-full cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
          >
            {busy ? 'Salvando...' : 'Confirmar e salvar'}
          </button>
        )}
      </div>
    </section>
  )
}
