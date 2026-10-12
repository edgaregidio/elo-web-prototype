import { useState } from 'react'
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
  onClose,
}: {
  target: EditorTarget
  readOnly?: boolean
  readOnlyReason?: string
  now: Date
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

  if (readOnly) {
    return (
      <section aria-label={`Política de ${name}`} className="space-y-2">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="font-semibold text-text-muted">Situação</dt>
          <dd>{row ? (POLICY_STATUS_LABELS[row.status] ?? row.status) : 'não configurada'}</dd>
          <dt className="font-semibold text-text-muted">Sincronizar vouchers</dt>
          <dd>{row ? (row.syncVouchers ? 'Sim' : 'Não') : '—'}</dd>
          <dt className="font-semibold text-text-muted">Enviar e-mail na emissão</dt>
          <dd>{row ? (row.sendIssuedEmail ? 'Sim' : 'Não') : '—'}</dd>
          <dt className="font-semibold text-text-muted">Sincronizar a partir de</dt>
          <dd>
            {row?.syncFrom
              ? formatSyncFrom(row.syncFrom)
              : scope === 'unit'
                ? 'herda da empresa'
                : '—'}
          </dd>
        </dl>
        {target.kind === 'unit' && <InheritanceNote unit={target.unit} company={target.company} />}
        <p role="note" className="text-xs font-semibold text-text-muted">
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
    <section aria-label={`Política de ${name}`} className="space-y-4">
      {target.kind === 'unit' && <InheritanceNote unit={target.unit} company={target.company} />}

      <fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy}>
        <label className="space-y-1 text-sm font-semibold text-text-base">
          <span className="block text-xs font-black uppercase tracking-wide text-text-muted">
            Situação
          </span>
          <select
            value={form.status}
            onChange={(event) => update({ status: event.target.value as SyncPolicyStatus })}
            className="w-full rounded-xl border border-border bg-input px-3 py-2"
          >
            {SYNC_POLICY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {POLICY_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-text-base">
          <input
            type="checkbox"
            checked={form.syncVouchers}
            onChange={(event) => update({ syncVouchers: event.target.checked })}
          />
          Sincronizar vouchers
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-text-base">
          <input
            type="checkbox"
            checked={form.sendIssuedEmail}
            onChange={(event) => update({ sendIssuedEmail: event.target.checked })}
          />
          Enviar e-mail na emissão
        </label>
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
        <p role="alert" className="text-sm font-bold text-red-500">
          {problem}
        </p>
      )}
      {write.error && (
        <p role="alert" className="text-sm font-bold text-red-500">
          {write.error}
        </p>
      )}

      {reviewing && (
        <div
          role="region"
          aria-label="Revisão das alterações"
          className="rounded-2xl border border-border bg-input/40 p-4 text-sm"
        >
          {changes.length === 0 ? (
            <p className="font-semibold text-text-muted">Nada mudou em relação ao gravado.</p>
          ) : (
            <ul className="space-y-1">
              {changes.map((change) => (
                <li key={change.field}>
                  <span className="font-semibold">{change.label}:</span> {change.from} → {change.to}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-2xl border border-border px-4 py-2 text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            Fechar
          </button>
        )}
        {!reviewing ? (
          <button
            type="button"
            onClick={() => setReviewing(true)}
            disabled={busy || problem !== null}
            className="rounded-2xl border border-primary px-4 py-2 text-sm font-bold text-primary cursor-pointer disabled:opacity-50"
          >
            Revisar alterações
          </button>
        ) : (
          <button
            type="button"
            onClick={() => write.mutate(body, { onSuccess: () => setReviewing(false) })}
            disabled={busy || problem !== null || changes.length === 0}
            className="rounded-2xl bg-primary px-4 py-2 text-sm font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Salvando...' : 'Confirmar e salvar'}
          </button>
        )}
      </div>
    </section>
  )
}
