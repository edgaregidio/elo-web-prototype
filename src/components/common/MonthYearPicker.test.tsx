import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MonthYearPicker } from './MonthYearPicker'

function option(select: HTMLElement, label: string) {
  return Array.from((select as HTMLSelectElement).options).find((o) => o.textContent === label)!
}

describe('MonthYearPicker', () => {
  it('mostra o mês e o ano do valor', () => {
    render(<MonthYearPicker value="2026-08" onChange={vi.fn()} max="2026-10" />)
    expect(screen.getByRole('combobox', { name: 'Mês' })).toHaveValue('08')
    expect(screen.getByRole('combobox', { name: 'Ano' })).toHaveValue('2026')
  })

  it('oferece os anos de min até max, do mais recente para o mais antigo', () => {
    render(<MonthYearPicker value="2026-08" onChange={vi.fn()} min="2025-01" max="2026-10" />)
    const years = Array.from(
      (screen.getByRole('combobox', { name: 'Ano' }) as HTMLSelectElement).options,
    ).map((o) => o.value)
    expect(years).toEqual(['2026', '2025'])
  })

  it('desabilita os meses depois de max no ano de max', () => {
    render(<MonthYearPicker value="2026-08" onChange={vi.fn()} max="2026-10" />)
    const month = screen.getByRole('combobox', { name: 'Mês' })
    expect(option(month, 'Outubro')).not.toBeDisabled()
    expect(option(month, 'Novembro')).toBeDisabled()
    expect(option(month, 'Dezembro')).toBeDisabled()
  })

  it('trocar o mês devolve AAAA-MM', async () => {
    const onChange = vi.fn()
    render(<MonthYearPicker value="2026-08" onChange={onChange} max="2026-10" />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mês' }), '07')
    expect(onChange).toHaveBeenCalledWith('2026-07')
  })

  it('trocar o ano rebaixa para max um mês que ficaria no futuro', async () => {
    const onChange = vi.fn()
    // dezembro/2025 → 2026: dezembro/2026 passa de max (outubro/2026).
    render(<MonthYearPicker value="2025-12" onChange={onChange} max="2026-10" />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Ano' }), '2026')
    expect(onChange).toHaveBeenCalledWith('2026-10')
  })

  it('trocar o ano mantém o mês quando ele cabe no intervalo', async () => {
    const onChange = vi.fn()
    render(<MonthYearPicker value="2026-03" onChange={onChange} max="2026-10" />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Ano' }), '2025')
    expect(onChange).toHaveBeenCalledWith('2025-03')
  })

  it('no modo ano mostra só o ano e devolve AAAA', async () => {
    const onChange = vi.fn()
    render(<MonthYearPicker granularity="year" value="2026" onChange={onChange} max="2026-10" />)
    expect(screen.queryByRole('combobox', { name: 'Mês' })).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Ano' }), '2025')
    expect(onChange).toHaveBeenCalledWith('2025')
  })
})
