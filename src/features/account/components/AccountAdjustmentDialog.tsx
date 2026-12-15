import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ApiError } from '../../../lib/api/api-error'
import { createAccountAdjustment } from '../api/account-api'
import {
  ADJUSTMENT_NOTE_MAX_LENGTH,
  ADJUSTMENT_NOTE_MIN_LENGTH,
  adjustmentBlockers,
  defaultAdjustmentDate,
  localDateString,
  occurredAtForAdjustment,
  parseReaisToCents,
  type AdjustmentDraft,
} from '../account'
import type { AccountDirection } from '../types/account.types'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { useFocusTrap } from '../../../hooks/use-focus-trap'

interface AccountAdjustmentDialogProps {
  partnerId: string
  /** O período em tela — decide a data com que o formulário abre. */
  period: string
  onCancel: () => void
  /** Chamado depois que a API aceitou o ajuste. Quem chama relê a conta. */
  onPosted: () => void
  /**
   * A API recusou com `SCOPED_ACCOUNT_CANNOT_ADJUST` (PP-831): o resumo que a
   * página tem diz conta inteira, mas o acesso de quem lê já é recortado. A
   * página relê o resumo; o diálogo fica aberto, com a explicação, e trava.
   */
  onScopedRefusal?: () => void
}

const INPUT_CLASS =
  'w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold text-text-base'
const LABEL_CLASS = 'text-[11px] font-semibold uppercase tracking-wider text-text-muted'

/**
 * O acerto manual da conta (PP-141): direção, valor, data e justificativa.
 *
 * **A confirmação fica impedida, e o motivo está no DOM.** O botão desabilitado
 * não recebe foco nem hover em leitor de tela, então as frases de
 * `adjustmentBlockers` ficam visíveis abaixo dele e ligadas por
 * `aria-describedby`. O limite de tamanho da justificativa é conferido aqui só
 * para IMPEDIR antes; quem decide é o servidor, cuja recusa
 * (`ACCOUNT_ADJUSTMENT_NOTE_INVALID`) mantém o diálogo aberto com o texto intacto.
 *
 * O valor é digitado em reais e convertido por STRING (`parseReaisToCents`), nunca
 * por ponto flutuante.
 */
export function AccountAdjustmentDialog({
  partnerId,
  period,
  onCancel,
  onPosted,
  onScopedRefusal,
}: AccountAdjustmentDialogProps) {
  const [draft, setDraft] = useState<AdjustmentDraft>({ direction: '', amount: '', note: '' })
  const [date, setDate] = useState(() => defaultAdjustmentDate(period))
  const [refusal, setRefusal] = useState<string | null>(null)
  // Recusado por recorte, repetir só repete o 403: o diálogo fica travado.
  const [scopedRefused, setScopedRefused] = useState(false)
  const dialogRef = useFocusTrap(true)
  // `mutation.isPending` é o valor capturado na renderização — não cobre a janela
  // entre o clique e o re-render que desabilita o botão. A ref é síncrona.
  const submittingRef = useRef(false)

  const mutation = useMutation({
    mutationFn: () =>
      createAccountAdjustment(partnerId, {
        direction: draft.direction as AccountDirection,
        amountCents: parseReaisToCents(draft.amount) as number,
        note: draft.note.trim(),
        occurredAt: occurredAtForAdjustment(date),
      }),
    // A recusa é mostrada DENTRO do diálogo (`refusal`), que fica aberto com o
    // texto intacto. Sem a flag, o default do `MutationCache` mostraria também
    // um toast por cima.
    meta: { skipGlobalErrorToast: true },
  })

  // Esc e "Cancelar" ficam travados enquanto o POST está em voo: fechar o
  // diálogo não cancela a requisição, e quem acha que cancelou tende a
  // lançar de novo, duplicando o ajuste.
  useEscapeKey(onCancel, !mutation.isPending)

  // O ajuste é de um fato que já aconteceu: uma data futura ordenaria o
  // lançamento depois de consumos que ainda nem existem.
  const today = localDateString(new Date())
  const blockers = [
    ...adjustmentBlockers(draft),
    ...(date > today ? ['A data não pode ser futura.'] : []),
  ]
  const blocked = blockers.length > 0 || !date

  const submit = async () => {
    if (blocked || scopedRefused || submittingRef.current || mutation.isPending) return
    submittingRef.current = true
    setRefusal(null)
    try {
      await mutation.mutateAsync()
      onPosted()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SCOPED_ACCOUNT_CANNOT_ADJUST') {
        setScopedRefused(true)
        onScopedRefusal?.()
      }
      setRefusal(
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            ACCOUNT_ADJUSTMENT_NOTE_INVALID: `A justificativa é obrigatória e precisa ter entre ${ADJUSTMENT_NOTE_MIN_LENGTH} e ${ADJUSTMENT_NOTE_MAX_LENGTH} caracteres.`,
            // PP-831: a central recortada por empresa/sala não lança ajuste — ele
            // não tem empresa e move o saldo da conta inteira. A tela só oferece o
            // botão depois que o resumo confirmou a conta inteira; chegar aqui é
            // um resumo em cache que já não vale (o acesso mudou na sessão).
            SCOPED_ACCOUNT_CANNOT_ADJUST:
              'Seu acesso é recortado por empresa ou sala, e o ajuste mexe no saldo da conta inteira do parceiro. Peça a quem vê a conta toda para lançá-lo.',
          },
          byStatus: {
            400: 'Confira o valor e a data do ajuste.',
            403: 'Seu perfil não pode lançar ajuste nesta conta.',
            404: 'Este parceiro não foi encontrado.',
          },
          fallback: 'Não foi possível lançar o ajuste.',
        }),
      )
    } finally {
      submittingRef.current = false
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="adjustment-title"
        className="w-full max-w-lg rounded-[28px] border border-border bg-card p-6 shadow-xl"
      >
        <h2 id="adjustment-title" className="text-xl font-semibold tracking-tighter text-text-base">
          Lançar ajuste na conta
        </h2>
        <p className="mt-1 text-sm font-medium text-text-muted">
          Um acerto que nenhum evento produziria. Fica registrado com a sua justificativa e o seu
          nome, e não altera o extrato mensal.
        </p>

        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className={LABEL_CLASS}>Tipo do ajuste</legend>
            {(
              [
                ['CREDIT', 'Entrada', 'a GAV passa a dever mais ao parceiro'],
                ['DEBIT', 'Saída', 'a GAV passa a dever menos ao parceiro'],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={value}
                className="flex items-center gap-3 text-sm font-bold text-text-base"
              >
                <input
                  type="radio"
                  name="direction"
                  value={value}
                  checked={draft.direction === value}
                  onChange={() => setDraft((d) => ({ ...d, direction: value }))}
                />
                <span>
                  {label} <span className="font-medium text-text-muted">— {hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <label className="flex flex-col gap-1">
            <span className={LABEL_CLASS}>Valor (R$)</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Valor"
              placeholder="0,00"
              value={draft.amount}
              onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className={LABEL_CLASS}>Data</span>
            <input
              type="date"
              aria-label="Data"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className={LABEL_CLASS}>Justificativa</span>
            <textarea
              aria-label="Justificativa"
              rows={3}
              value={draft.note}
              onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
              className={INPUT_CLASS}
            />
            <span className="text-xs font-medium text-text-muted">
              {draft.note.trim().length}/{ADJUSTMENT_NOTE_MAX_LENGTH}
            </span>
          </label>

          {refusal && (
            <p role="alert" className="text-sm font-bold text-red-500">
              {refusal}
            </p>
          )}

          {blocked && (
            <ul
              id="adjustment-blockers"
              data-slot="adjustment-blockers"
              className="flex flex-col gap-1 text-xs font-bold text-text-muted"
            >
              {blockers.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
              {!date && <li>Informe a data do ajuste.</li>}
            </ul>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={mutation.isPending}
              className="rounded-2xl border border-border px-4 py-3 text-sm font-semibold text-text-base disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={blocked || scopedRefused || mutation.isPending}
              aria-describedby={blocked ? 'adjustment-blockers' : undefined}
              className="rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {mutation.isPending ? 'Lançando…' : 'Lançar ajuste'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
