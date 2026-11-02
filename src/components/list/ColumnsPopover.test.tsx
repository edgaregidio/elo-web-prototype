import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DragEndEvent } from '@dnd-kit/core'
import { ColumnsPopover } from './ColumnsPopover'

const COLUMNS = [
  { id: 'name', label: 'Nome', essential: false },
  { id: 'status', label: 'Status', essential: false },
  { id: 'actions', label: 'Ações', essential: true },
]

// `DndContext` wires real pointer/keyboard listeners via a `PointerSensor`
// and a `KeyboardSensor`, neither of which is practical to drive end-to-end
// in jsdom (no real geometry/pointer capture). We keep the rest of
// `@dnd-kit/core` real (sensors, `closestCenter`, types) and only replace
// `DndContext` itself so we can capture the `onDragEnd` callback the
// component wires up, then invoke it directly with a realistic
// `DragEndEvent`-shaped payload — this exercises the component's own
// `handleDragEnd`/`arrayMove` reorder logic exactly as `DndContext` would
// call it, regardless of which sensor (pointer or keyboard) triggered it.
let capturedOnDragEnd: ((event: DragEndEvent) => void) | undefined

vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual<typeof import('@dnd-kit/core')>('@dnd-kit/core')
  return {
    ...actual,
    DndContext: ({
      children,
      onDragEnd,
    }: {
      children: React.ReactNode
      onDragEnd?: (event: DragEndEvent) => void
    }) => {
      capturedOnDragEnd = onDragEnd
      return children
    },
  }
})

function makeDragEndEvent(activeId: string, overId: string): DragEndEvent {
  return {
    activatorEvent: new Event('keydown'),
    active: {
      id: activeId,
      data: { current: undefined },
      rect: { current: { initial: null, translated: null } },
    },
    over: {
      id: overId,
      data: { current: undefined },
      rect: { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 },
    },
    collisions: null,
    delta: { x: 0, y: 0 },
  } as unknown as DragEndEvent
}

describe('ColumnsPopover (PP-468)', () => {
  afterEach(() => {
    capturedOnDragEnd = undefined
  })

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

  it('arrastar uma coluna além de outra reordena (handleDragEnd + arrayMove)', () => {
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
    expect(capturedOnDragEnd).toBeDefined()

    // Arrasta "name" (índice 0) por sobre "actions" (índice 2): par
    // NÃO-adjacente de propósito. Com índices adjacentes (ex.: "status"
    // sobre "name"), `arrayMove` (splice-based) produz o mesmo resultado
    // independente da ordem dos argumentos `oldIndex`/`newIndex` — um teste
    // assim fica "cego" a uma inversão desses argumentos em `handleDragEnd`.
    // Com distância >= 2 os resultados divergem, então este par realmente
    // verifica que `oldIndex` vem de `active.id` e `newIndex` de `over.id`.
    // O drag-end real do @dnd-kit (via ponteiro OU teclado — `KeyboardSensor`
    // dispara exatamente o mesmo `onDragEnd`) chegaria com esse mesmo
    // formato de evento.
    capturedOnDragEnd?.(makeDragEndEvent('name', 'actions'))

    expect(onChange).toHaveBeenCalledWith({
      columnOrder: ['status', 'actions', 'name'],
      hiddenColumns: [],
    })
  })

  it('arrastar uma coluna para a própria posição ou sem destino válido não chama onChange', () => {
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

    capturedOnDragEnd?.(makeDragEndEvent('status', 'status'))
    capturedOnDragEnd?.({ ...makeDragEndEvent('status', 'status'), over: null } as DragEndEvent)

    expect(onChange).not.toHaveBeenCalled()
  })

  it('cada alça de arraste tem aria-label identificando a coluna (acessibilidade de teclado)', () => {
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

    // Colunas não essenciais recebem a alça de arraste, focável e com
    // aria-label — é por ela que o `KeyboardSensor` (Space/setas) entra em
    // cena; a coluna essencial ("Ações") não é arrastável e não tem alça.
    expect(screen.getByRole('button', { name: /reordenar nome/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /reordenar status/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /reordenar ações/i })).not.toBeInTheDocument()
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
