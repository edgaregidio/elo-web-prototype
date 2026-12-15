import { useId, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '../../../components/common/Dialog'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { updateStatementWindow } from '../api/statement-windows-api'
import {
  CLOSING_DAYS,
  LAST_CLOSING_DAY,
  closingDayLabel,
  scheduledChangeLabel,
} from '../statement-windows'
import type { StatementWindow } from '../types/statement-window.types'

export type ClosingDayDialogWindow = Pick<
  StatementWindow,
  'establishmentId' | 'name' | 'statementClosingDay' | 'pendingClosingDay' | 'effectiveFrom'
>

interface ClosingDayDialogProps {
  closingWindow: ClosingDayDialogWindow
  onClose: () => void
  /** A janela devolvida pelo `PATCH`, depois de gravar. */
  onSaved?: (updated: StatementWindow) => void
}

function toOption(day: number | null): string {
  return day === null ? LAST_CLOSING_DAY : String(day)
}

function fromOption(value: string): number | null {
  return value === LAST_CLOSING_DAY ? null : Number(value)
}

/**
 * Troca o dia de fechamento de um parceiro (`PATCH /statement-windows/{id}`).
 * Abre no dia agendado, quando há troca, ou no vigente. Escolher o dia vigente
 * com troca agendada cancela a troca — a API trata, a tela só explica.
 */
export function ClosingDayDialog({ closingWindow, onClose, onSaved }: ClosingDayDialogProps) {
  const queryClient = useQueryClient()
  const selectId = useId()
  const scheduled = scheduledChangeLabel(closingWindow)
  const initial = toOption(
    scheduled ? closingWindow.pendingClosingDay : closingWindow.statementClosingDay,
  )
  const [value, setValue] = useState(initial)
  const day = fromOption(value)
  const cancelsSchedule = scheduled !== null && day === closingWindow.statementClosingDay

  const mutation = useMutation({
    mutationFn: (next: number | null) => updateStatementWindow(closingWindow.establishmentId, next),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.statementWindows.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all }),
      ])
      notify.success(
        cancelsSchedule ? 'Troca agendada cancelada' : 'Dia de fechamento alterado',
        `${updated.name}: ${scheduledChangeLabel(updated) ?? closingDayLabel(updated.statementClosingDay)}.`,
      )
      onSaved?.(updated)
      onClose()
    },
    onError: (err) =>
      notify.error(
        'Falha ao alterar o dia de fechamento',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            400: 'Dia de fechamento inválido.',
            403: 'Seu usuário não tem permissão para alterar janelas de fechamento.',
            404: 'Parceiro não encontrado.',
          },
          fallback: 'Não foi possível alterar o dia de fechamento. Tente novamente em instantes.',
        }),
      ),
  })

  const save = () => {
    // Sem mudança, a API responderia 200 sem gravar: a tela fecha sem aviso.
    if (value === initial) {
      onClose()
      return
    }
    mutation.mutate(day)
  }

  return (
    <Dialog
      title="Alterar dia de fechamento"
      onClose={onClose}
      dismissible={!mutation.isPending}
      actions={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            className="rounded-2xl border border-border px-5 py-3 text-sm font-bold text-text-base disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={mutation.isPending}
            className="rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            {mutation.isPending ? 'Salvando...' : cancelsSchedule ? 'Cancelar troca' : 'Salvar'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-base font-bold text-text-base">{closingWindow.name}</p>

        <dl className="grid grid-cols-1 gap-2 rounded-2xl border border-border/70 bg-page/40 p-4 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="font-bold uppercase tracking-wider">Vigente</dt>
            <dd className="font-bold text-text-base">
              {closingDayLabel(closingWindow.statementClosingDay)}
            </dd>
          </div>
          {scheduled && (
            <div className="flex justify-between gap-3">
              <dt className="font-bold uppercase tracking-wider">Agendado</dt>
              <dd className="font-bold text-text-base">{scheduled}</dd>
            </div>
          )}
        </dl>

        <label htmlFor={selectId} className="block">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
            Dia de fechamento
          </span>
          <select
            id={selectId}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            disabled={mutation.isPending}
            className="mt-2 h-11 w-full rounded-xl border border-border bg-input px-3 text-sm font-bold text-text-base outline-none focus:border-primary"
          >
            <option value={LAST_CLOSING_DAY}>Último dia do mês (padrão)</option>
            {CLOSING_DAYS.map((d) => (
              <option key={d} value={String(d)}>
                Dia {d}
              </option>
            ))}
          </select>
        </label>

        <p>
          O extrato fecha no dia escolhido; em meses mais curtos, no último dia. A mudança vale a
          partir do próximo período.
        </p>
        {day !== null && day >= 29 && (
          <p role="note" className="text-xs font-bold text-amber-600">
            Em meses sem o dia {day} (fevereiro{day === 31 ? ' e os meses de 30 dias' : ''}), o
            extrato fecha no último dia do mês.
          </p>
        )}
        {cancelsSchedule && (
          <p role="note" className="text-xs font-bold text-text-base">
            Este é o dia vigente: salvar cancela a troca agendada.
          </p>
        )}
      </div>
    </Dialog>
  )
}
