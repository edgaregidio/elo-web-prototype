import { useId, useState } from 'react'
import { Switch } from '../../../components/common/Switch'
import {
  formatSyncFrom,
  fromSyncFromInstant,
  toSyncFromInstant,
  todayInSaoPaulo,
} from '../sync-from'

/**
 * A data de início da sincronização (PP-345, R3.10): só DATA, interpretada
 * como 00:00 em São Paulo; o máximo é hoje (nunca "agora", nunca futuro).
 *
 * `value` é o instante ISO como a API o guarda. Um valor gravado fora da
 * meia-noite é preservado como veio até alguém trocar a data.
 *
 * Na unidade (`inheritFrom` definido), "herdar da empresa" é a ausência do
 * valor (`null`), que vira a ausência da chave no PUT.
 */
export function SyncFromPicker({
  value,
  onChange,
  now,
  inheritFrom,
  disabled,
}: {
  value: string | null
  onChange: (value: string | null) => void
  now: Date
  /** Só na unidade: o `syncFrom` da empresa (ou `null` se ela não tem). */
  inheritFrom?: string | null
  disabled?: boolean
}) {
  const id = useId()
  const isUnit = inheritFrom !== undefined
  // Data própria escolhida, ainda sem dia: a empresa pode não ter data a
  // copiar, e "sem valor" não pode voltar a significar "herdar".
  const [ownDate, setOwnDate] = useState(value !== null)
  const inheriting = isUnit && value === null && !ownDate
  const shown = value ? fromSyncFromInstant(value) : null
  const max = todayInSaoPaulo(now)

  return (
    <fieldset
      className="w-full min-w-0 border-t border-border/70 pt-3.5 space-y-2.5"
      disabled={disabled}
    >
      <legend className="sr-only">Sincronizar a partir de</legend>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          Sincronizar a partir de
        </span>
        {isUnit && (
          <Switch
            checked={inheriting}
            onChange={(checked) => {
              setOwnDate(!checked)
              onChange(checked ? null : (inheritFrom ?? null))
            }}
            label={
              <span className="text-xs font-medium text-text-base">
                Herdar da empresa
                {inheritFrom ? ` (${formatSyncFrom(inheritFrom)})` : ' (a empresa não tem data)'}
              </span>
            }
          />
        )}
      </div>
      {!inheriting && (
        <div className="space-y-1.5">
          <label htmlFor={id} className="sr-only">
            Data de início
          </label>
          <input
            id={id}
            type="date"
            max={max}
            value={shown?.date ?? ''}
            onChange={(event) => {
              const date = event.target.value
              if (!date) return onChange(null)
              // Fora do permitido (futuro): o navegador já recusa pelo `max`;
              // digitado à mão, não muda o valor.
              if (date > max) return
              // A mesma data de um valor fora da meia-noite: preserva o valor.
              if (value && shown?.date === date) return
              onChange(toSyncFromInstant(date))
            }}
            className="h-10 w-full rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base sm:w-52"
          />
          {shown?.nonMidnight && (
            <p className="text-[11px] font-medium text-text-muted">
              O valor gravado não é a meia-noite de São Paulo ({new Date(value!).toISOString()}).
              Ele é mantido como está até você escolher outra data.
            </p>
          )}
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-text-muted">
        Só a data: vale desde 00:00 (horário de Brasília) do dia escolhido, e no máximo hoje.
        Brindes cadastrados no TSE antes dela não viram voucher. Um casal cadastrado antes da data
        pode ficar de fora mesmo com brinde novo — a admissão do casal pelo brinde está a caminho
        (PP-343); até lá, escolha uma data que cubra os casais que precisam entrar.
      </p>
    </fieldset>
  )
}
