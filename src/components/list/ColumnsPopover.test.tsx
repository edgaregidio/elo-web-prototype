import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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

  describe('casca do Headless UI (revisão final, achado 3)', () => {
    const renderInClippingParent = () =>
      render(
        <div data-testid="clipping-parent" className="overflow-hidden">
          <ColumnsPopover
            columns={COLUMNS}
            columnOrder={['name', 'status', 'actions']}
            hiddenColumns={[]}
            onChange={vi.fn()}
            onReset={vi.fn()}
          />
        </div>,
      )

    it('o painel é renderizado em portal, fora do ancestral com overflow-hidden', async () => {
      renderInClippingParent()
      fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
      const reset = await screen.findByRole('button', { name: /restaurar padrão/i })
      expect(screen.getByTestId('clipping-parent')).not.toContainElement(reset)
    })

    it('marcar/desmarcar uma coluna não fecha o painel', async () => {
      renderInClippingParent()
      fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
      fireEvent.click(await screen.findByRole('checkbox', { name: /status/i }))
      expect(screen.getByRole('checkbox', { name: /status/i })).toBeInTheDocument()
    })

    it('Escape fecha o painel', async () => {
      renderInClippingParent()
      const button = screen.getByRole('button', { name: /colunas/i })
      fireEvent.click(button)
      await screen.findByRole('checkbox', { name: /status/i })
      expect(button).toHaveAttribute('aria-expanded', 'true')
      fireEvent.keyDown(button, { key: 'Escape' })
      await waitFor(() =>
        expect(screen.queryByRole('checkbox', { name: /status/i })).not.toBeInTheDocument(),
      )
      expect(button).toHaveAttribute('aria-expanded', 'false')
    })

    it('clique fora fecha o painel', async () => {
      render(
        <>
          <button type="button">fora</button>
          <ColumnsPopover
            columns={COLUMNS}
            columnOrder={['name', 'status', 'actions']}
            hiddenColumns={[]}
            onChange={vi.fn()}
            onReset={vi.fn()}
          />
        </>,
      )
      fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
      await screen.findByRole('checkbox', { name: /status/i })
      const outside = screen.getByRole('button', { name: 'fora' })
      fireEvent.pointerDown(outside)
      fireEvent.mouseDown(outside)
      fireEvent.pointerUp(outside)
      fireEvent.mouseUp(outside)
      fireEvent.click(outside)
      await waitFor(() =>
        expect(screen.queryByRole('checkbox', { name: /status/i })).not.toBeInTheDocument(),
      )
    })
  })
})
