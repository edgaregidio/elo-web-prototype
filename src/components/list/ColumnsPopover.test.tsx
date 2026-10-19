import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ColumnsPopover } from './ColumnsPopover'

const COLUMNS = [
  { id: 'name', label: 'Nome', essential: false },
  { id: 'status', label: 'Status', essential: false },
  { id: 'actions', label: 'Ações', essential: true },
]

describe('ColumnsPopover (PP-468)', () => {
  it('abre e lista toda coluna, essencial desabilitada e sempre marcada', () => {
    render(
      <ColumnsPopover
        columns={COLUMNS}
        columnOrder={['name', 'status', 'actions']}
        hiddenColumns={[]}
        onChange={vi.fn()}
        onReset={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
    const actionsCheckbox = screen.getByRole('checkbox', { name: /ações/i })
    expect(actionsCheckbox).toBeChecked()
    expect(actionsCheckbox).toBeDisabled()
  })

  it('desmarcar uma coluna hideable chama onChange com ela em hiddenColumns', () => {
    const onChange = vi.fn()
    render(
      <ColumnsPopover
        columns={COLUMNS}
        columnOrder={['name', 'status', 'actions']}
        hiddenColumns={[]}
        onChange={onChange}
        onReset={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
    fireEvent.click(screen.getByRole('checkbox', { name: /status/i }))
    expect(onChange).toHaveBeenCalledWith({
      columnOrder: ['name', 'status', 'actions'],
      hiddenColumns: ['status'],
    })
  })

  it('"Restaurar padrão" chama onReset', () => {
    const onReset = vi.fn()
    render(
      <ColumnsPopover
        columns={COLUMNS}
        columnOrder={['name', 'status', 'actions']}
        hiddenColumns={[]}
        onChange={vi.fn()}
        onReset={onReset}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
    fireEvent.click(screen.getByRole('button', { name: /restaurar padrão/i }))
    expect(onReset).toHaveBeenCalled()
  })
})
