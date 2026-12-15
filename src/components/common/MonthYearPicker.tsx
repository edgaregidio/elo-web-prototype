import { useId } from 'react'
import { FIRST_PERIOD, MONTH_NAMES, clampPeriod, latestStatementPeriod } from '../../lib/period'

const LABEL_CLASS = 'text-[11px] font-semibold uppercase tracking-wider text-text-muted'
const SELECT_CLASS =
  'rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold text-text-base cursor-pointer'

interface MonthYearPickerProps {
  /** `AAAA-MM` no modo `month`; `AAAA` no modo `year`. */
  value: string
  onChange: (value: string) => void
  /** Primeiro mês oferecido, `AAAA-MM`. Padrão: o início da operação. */
  min?: string
  /** Último mês oferecido, `AAAA-MM`. Padrão: o mês corrente (o UTC, se já virou). */
  max?: string
  granularity?: 'month' | 'year'
}

/**
 * Escolha de mês e ano em dois `<select>` nativos.
 *
 * Não é um `<input type="month">`: `min`/`max` não são aplicados do mesmo
 * jeito entre navegadores (o Firefox desktop mostra um campo de texto), e o
 * modo só-ano não existe nele.
 */
export function MonthYearPicker({
  value,
  onChange,
  min = FIRST_PERIOD,
  max = latestStatementPeriod(),
  granularity = 'month',
}: MonthYearPickerProps) {
  const id = useId()
  const [year, month = '01'] = value.split('-')

  const minYear = Number(min.slice(0, 4))
  const maxYear = Number(max.slice(0, 4))
  const years = Array.from({ length: Math.max(maxYear - minYear + 1, 1) }, (_, i) =>
    String(maxYear - i),
  )

  const handleYear = (nextYear: string) => {
    if (granularity === 'year') {
      onChange(nextYear)
      return
    }
    // Um mês que não existe no ano novo (o futuro, ou antes da operação)
    // vira o limite mais próximo, em vez de produzir um período impossível.
    onChange(clampPeriod(`${nextYear}-${month}`, min, max))
  }

  return (
    <div className="flex items-end gap-3">
      {granularity === 'month' && (
        <label className="flex flex-col gap-1" htmlFor={`${id}-month`}>
          <span className={LABEL_CLASS}>Mês</span>
          <select
            id={`${id}-month`}
            value={month}
            onChange={(e) => onChange(`${year}-${e.target.value}`)}
            className={SELECT_CLASS}
          >
            {MONTH_NAMES.map((name, index) => {
              const mm = String(index + 1).padStart(2, '0')
              const period = `${year}-${mm}`
              return (
                <option key={mm} value={mm} disabled={period < min || period > max}>
                  {name}
                </option>
              )
            })}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1" htmlFor={`${id}-year`}>
        <span className={LABEL_CLASS}>Ano</span>
        <select
          id={`${id}-year`}
          value={year}
          onChange={(e) => handleYear(e.target.value)}
          className={SELECT_CLASS}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
