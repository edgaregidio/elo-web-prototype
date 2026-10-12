import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
// @tanstack/react-table is on v9 here; DataTable re-exports the v8-shaped
// `ColumnDef<TData, TValue>` from the official legacy compatibility bridge
// (see the comment in DataTable.tsx) so column defs stay two-generic.
import { useListState } from '../../hooks/use-list-state'
import { DataTable, type ColumnDef } from './DataTable'
import { renderWithProviders, paganaUser } from '../../test/renderWithProviders'

interface Row {
  id: string
  name: string
}
const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    id: 'name',
    header: 'Nome',
    cell: ({ row }) => row.original.name,
    meta: { sortKey: 'name' },
  },
]

function Harness(props: {
  data: Row[]
  columns?: ColumnDef<Row, unknown>[]
  isPending?: boolean
  isError?: boolean
  onRetry?: () => void
  onRowClick?: (row: Row) => void
}) {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={props.columns ?? COLUMNS}
      data={props.data}
      total={props.data.length}
      list={list}
      isPending={props.isPending ?? false}
      isError={props.isError ?? false}
      onRetry={props.onRetry ?? (() => {})}
      onRowClick={props.onRowClick}
      emptyMessage="Nenhum registro com esses filtros."
    />
  )
}

const mount = (ui: React.ReactElement) => renderWithProviders(ui, { user: paganaUser() })

describe('DataTable', () => {
  it.each([false, true])(
    'omite cabeçalho e dados protegidos conforme permissão (%s)',
    (allowed) => {
      const columns: ColumnDef<Row, unknown>[] = [
        ...COLUMNS,
        {
          id: 'secret',
          header: 'Confidencial',
          cell: () => 'Dado restrito',
          meta: { requires: 'canManageUsers' },
        },
      ]
      renderWithProviders(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />, {
        user: paganaUser({ permissions: allowed ? ['canManageUsers'] : [] }),
      })
      expect(Boolean(screen.queryByText('Confidencial'))).toBe(allowed)
      expect(Boolean(screen.queryByText('Dado restrito'))).toBe(allowed)
      expect(screen.getByText('Maria')).toBeInTheDocument()
    },
  )

  it('renders rows and a sortable header button', () => {
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByText('Maria')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /nome/i })).toBeInTheDocument()
  })

  it('shows the empty state when there are no rows', () => {
    mount(<Harness data={[]} />)
    expect(screen.getByText('Nenhum registro com esses filtros.')).toBeInTheDocument()
  })

  it('shows a retry action on error and calls it', () => {
    const onRetry = vi.fn()
    mount(<Harness data={[]} isError onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: /tentar novamente/i }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('shows skeleton rows while pending', () => {
    const { container } = mount(<Harness data={[]} isPending />)
    expect(container.querySelectorAll('[data-slot="skeleton-row"]').length).toBeGreaterThan(0)
  })

  it('right-aligns header and body cell for a column with meta.align: "right"', () => {
    const alignedColumns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      {
        id: 'actions',
        header: 'Ações',
        cell: () => 'x',
        meta: { align: 'right' },
      },
    ]
    function AlignedHarness() {
      const list = useListState({ filters: [], defaultSort: 'name' })
      return (
        <DataTable
          columns={alignedColumns}
          data={[{ id: '1', name: 'Maria' }]}
          total={1}
          list={list}
          isPending={false}
          isError={false}
          onRetry={() => {}}
          emptyMessage="Nenhum registro com esses filtros."
        />
      )
    }
    mount(<AlignedHarness />)
    expect(screen.getByRole('columnheader', { name: 'Ações' })).toHaveClass('text-right')
    expect(screen.getByText('x').closest('td')).toHaveClass('text-right')
    // The sortable "Nome" column stays unaffected — no align meta, no text-right.
    expect(screen.getByRole('columnheader', { name: /nome/i })).not.toHaveClass('text-right')
  })

  it('hides a column whose requirement the user does not meet', () => {
    const restrictedColumns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      {
        id: 'audit',
        header: 'Auditoria',
        cell: () => 'restrito',
        meta: { requires: 'canViewAudit' },
      },
    ]
    function RestrictedHarness() {
      const list = useListState({ filters: [], defaultSort: 'name' })
      return (
        <DataTable
          columns={restrictedColumns}
          data={[{ id: '1', name: 'Maria' }]}
          total={1}
          list={list}
          isPending={false}
          isError={false}
          onRetry={() => {}}
          emptyMessage="Nenhum registro."
        />
      )
    }

    mount(<RestrictedHarness />)
    expect(screen.queryByText('Auditoria')).not.toBeInTheDocument()
    expect(screen.queryByText('restrito')).not.toBeInTheDocument()
  })

  describe('linha clicável', () => {
    afterEach(() => vi.restoreAllMocks())
    const row = () => screen.getByText('Maria').closest('tr') as HTMLElement

    it('clique simples abre a linha', () => {
      const onRowClick = vi.fn()
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      fireEvent.click(row())
      expect(onRowClick).toHaveBeenCalledWith({ id: '1', name: 'Maria' })
    })

    it('terminar uma seleção de texto na linha NÃO navega', () => {
      const onRowClick = vi.fn()
      vi.spyOn(window, 'getSelection').mockReturnValue({
        toString: () => 'Maria',
      } as unknown as Selection)
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      fireEvent.click(row())
      expect(onRowClick).not.toHaveBeenCalled()
    })

    it.each([
      ['Ctrl', { ctrlKey: true }],
      ['Cmd', { metaKey: true }],
      ['Shift', { shiftKey: true }],
      ['botão do meio', { button: 1 }],
    ])('%s+clique NÃO navega na mesma aba', (_nome, init) => {
      const onRowClick = vi.fn()
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      fireEvent.click(row(), init)
      expect(onRowClick).not.toHaveBeenCalled()
    })
  })
})
