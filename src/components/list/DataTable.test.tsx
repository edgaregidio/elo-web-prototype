import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
// @tanstack/react-table is on v9 here; DataTable re-exports the v8-shaped
// `ColumnDef<TData, TValue>` from the official legacy compatibility bridge
// (see the comment in DataTable.tsx) so column defs stay two-generic.
import { useListState } from '../../hooks/use-list-state'
import { DataTable, type ColumnDef } from './DataTable'

interface Row { id: string; name: string }
const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    id: 'name',
    header: 'Nome',
    cell: ({ row }) => row.original.name,
    meta: { sortKey: 'name' },
  },
]

function Harness(props: { data: Row[]; isPending?: boolean; isError?: boolean; onRetry?: () => void }) {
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

const mount = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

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
})
