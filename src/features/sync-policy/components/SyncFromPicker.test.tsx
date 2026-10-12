import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SyncFromPicker } from './SyncFromPicker'

// 23:30 em São Paulo do dia 08 = 02:30Z do dia 09: "hoje" ainda é 08.
const NOW = new Date('2026-10-09T02:30:00Z')

describe('SyncFromPicker (PP-345, R3.10)', () => {
  it('só data, no máximo hoje em São Paulo, e sem opção "agora"', () => {
    render(<SyncFromPicker value={null} onChange={() => {}} now={NOW} />)
    const input = screen.getByLabelText('Data de início')
    expect(input).toHaveAttribute('type', 'date')
    expect(input).toHaveAttribute('max', '2026-10-08')
    expect(screen.queryByText(/agora/i)).not.toBeInTheDocument()
    expect(screen.getByText(/casal cadastrado antes da data/)).toBeInTheDocument()
  })

  it('escolher a data manda a meia-noite de São Paulo', async () => {
    const onChange = vi.fn()
    render(<SyncFromPicker value={null} onChange={onChange} now={NOW} />)
    const input = screen.getByLabelText('Data de início')
    await userEvent.type(input, '2026-10-01')
    expect(onChange).toHaveBeenLastCalledWith('2026-10-01T03:00:00.000Z')
  })

  it('na unidade, "herdar da empresa" mostra a data dela e é o vazio', async () => {
    const onChange = vi.fn()
    render(
      <SyncFromPicker
        value={null}
        onChange={onChange}
        now={NOW}
        inheritFrom="2026-05-29T03:00:00.000Z"
      />,
    )
    const inherit = screen.getByRole('checkbox', { name: /Herdar da empresa \(29\/05\/2026\)/ })
    expect(inherit).toBeChecked()
    expect(screen.queryByLabelText('Data de início')).not.toBeInTheDocument()
    await userEvent.click(inherit)
    expect(onChange).toHaveBeenCalledWith('2026-05-29T03:00:00.000Z')
  })

  it('valor gravado fora da meia-noite é preservado e explicado', () => {
    render(<SyncFromPicker value="2026-05-29T15:42:00.000Z" onChange={() => {}} now={NOW} />)
    expect(screen.getByLabelText('Data de início')).toHaveValue('2026-05-29')
    expect(screen.getByText(/não é a meia-noite de São Paulo/)).toBeInTheDocument()
  })
})
