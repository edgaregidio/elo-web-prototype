import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @tanstack/react-table is on v9 here; DataTable re-exports the v8-shaped
// `ColumnDef<TData, TValue>` from the official legacy compatibility bridge
// (see the comment in DataTable.tsx) so column defs stay two-generic.
import { useListState } from '../../hooks/use-list-state'
import { DataTable, type ColumnDef } from './DataTable'
import { renderWithProviders, paganaUser } from '../../test/renderWithProviders'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateMock }
})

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
  isPending?: boolean
  isError?: boolean
  onRetry?: () => void
}) {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={COLUMNS}
      data={props.data}
      total={props.data.length}
      list={list}
      isPending={props.isPending ?? false}
      isError={props.isError ?? false}
      onRetry={props.onRetry ?? (() => {})}
      emptyMessage="Nenhum registro com esses filtros."
    />
  )
}

const mount = (ui: React.ReactElement, route?: string) =>
  renderWithProviders(ui, { user: paganaUser(), route })

describe('DataTable', () => {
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
})

const onEdit = vi.fn()
const onRowClick = vi.fn()

const columnsWithButton: ColumnDef<Row, unknown>[] = [
  ...COLUMNS,
  {
    id: 'actions',
    header: 'Ações',
    cell: ({ row }) => (
      <button type="button" onClick={() => onEdit(row.original.id)}>
        Editar
      </button>
    ),
  },
]

function LinkHarness(props: { data: Row[]; onRowClick?: (row: Row) => void }) {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={columnsWithButton}
      data={props.data}
      total={props.data.length}
      list={list}
      isPending={false}
      isError={false}
      onRetry={() => {}}
      emptyMessage="Nenhum registro com esses filtros."
      getRowHref={(row) => `/parceiros/${row.id}`}
      onRowClick={props.onRowClick}
    />
  )
}

function OnlyClickHarness() {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={COLUMNS}
      data={[{ id: '1', name: 'Maria' }]}
      total={1}
      list={list}
      isPending={false}
      isError={false}
      onRetry={() => {}}
      emptyMessage="Nenhum registro."
      onRowClick={onRowClick}
    />
  )
}

describe('DataTable: navegação por linha (PP-101)', () => {
  beforeEach(() => {
    vi.spyOn(window, 'open').mockImplementation(() => null)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('click on the row navigates to getRowHref', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByText('Maria').closest('tr')!)
    expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
  })

  it('Enter on the row navigates', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.keyDown(screen.getByText('Maria').closest('tr')!, { key: 'Enter' })
    expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
  })

  it('keeps ?empresa= from the current URL when navigating', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />, '/?empresa=c1')
    fireEvent.click(screen.getByText('Maria').closest('tr')!)
    expect(navigateMock).toHaveBeenCalledWith('/parceiros/1?empresa=c1')
  })

  it('Ctrl+click opens a new tab and does not navigate', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByText('Maria').closest('tr')!, { ctrlKey: true })
    expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('Meta+click (Cmd) opens a new tab and does not navigate', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByText('Maria').closest('tr')!, { metaKey: true })
    expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('middle click (auxclick, button 1) opens a new tab and does not navigate', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent(
      screen.getByText('Maria').closest('tr')!,
      new MouseEvent('auxclick', { bubbles: true, button: 1 }),
    )
    expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('click on an inner button runs the button handler and does not navigate', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(onEdit).toHaveBeenCalledWith('1')
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('has role=link and tabIndex 0 only when getRowHref is set', () => {
    mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
    const row = screen.getByText('Maria').closest('tr')!
    expect(row).toHaveAttribute('role', 'link')
    expect(row).toHaveAttribute('tabIndex', '0')
  })

  it('rows without getRowHref/onRowClick have no role=link nor tabIndex', () => {
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    const row = screen.getByText('Maria').closest('tr')!
    expect(row).not.toHaveAttribute('role')
    expect(row).not.toHaveAttribute('tabindex')
  })

  it('with onRowClick only: click calls it', () => {
    mount(<OnlyClickHarness />)
    fireEvent.click(screen.getByText('Maria').closest('tr')!)
    expect(onRowClick).toHaveBeenCalledWith({ id: '1', name: 'Maria' })
  })
})
