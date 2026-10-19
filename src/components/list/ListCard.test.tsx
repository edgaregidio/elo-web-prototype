import { screen, fireEvent } from '@testing-library/react'
import { getCoreRowModel, useLegacyTable as useReactTable, type LegacyColumnDef } from '@tanstack/react-table/legacy'
import { describe, expect, it, vi } from 'vitest'
import { renderWithLocation } from '../../test/renderWithProviders'
import { ListCard } from './ListCard'

interface Row {
  id: string
  name: string
  status: string
  email: string
}

const BASE_COLUMNS: LegacyColumnDef<Row, unknown>[] = [
  { id: 'name', header: 'Nome', cell: ({ row }) => row.original.name, meta: { cardRole: 'title' } },
  { id: 'status', header: 'Status', cell: ({ row }) => row.original.status, meta: { cardRole: 'highlight' } },
  { id: 'email', header: 'E-mail', cell: ({ row }) => row.original.email },
  {
    id: 'actions',
    header: 'Ações',
    cell: () => <button type="button">Editar</button>,
    meta: { cardRole: 'actions' },
  },
]

function Harness({
  columns = BASE_COLUMNS,
  columnVisibility = {},
  onRowClick,
  getRowHref,
}: {
  columns?: LegacyColumnDef<Row, unknown>[]
  columnVisibility?: Record<string, boolean>
  onRowClick?: (row: Row) => void
  getRowHref?: (row: Row) => string
}) {
  const data: Row[] = [{ id: '1', name: 'Maria', status: 'Ativo', email: 'maria@x.com' }]
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    state: { columnVisibility },
  })
  return <ListCard row={table.getRowModel().rows[0]} onRowClick={onRowClick} getRowHref={getRowHref} />
}

describe('ListCard (PP-469)', () => {
  it('renderiza title, highlight, secondary e actions em áreas distintas', () => {
    renderWithLocation(<Harness />)
    expect(screen.getByText('Maria')).toBeInTheDocument()
    expect(screen.getByText('Ativo')).toBeInTheDocument()
    expect(screen.getByText('maria@x.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
  })

  it('coluna oculta (columnVisibility) não aparece no card', () => {
    renderWithLocation(<Harness columnVisibility={{ email: false }} />)
    expect(screen.queryByText('maria@x.com')).not.toBeInTheDocument()
  })

  it('sem coluna title, cai na primeira coluna visível não-interativa', () => {
    const columns: LegacyColumnDef<Row, unknown>[] = [
      { id: 'name', header: 'Nome', cell: ({ row }) => row.original.name },
      { id: 'status', header: 'Status', cell: ({ row }) => row.original.status },
    ]
    renderWithLocation(<Harness columns={columns} />)
    // "Maria" ainda aparece (como título, não como duplicata em secondary) —
    // não dá pra testar estilo aqui, só que não some e não duplica.
    expect(screen.getAllByText('Maria')).toHaveLength(1)
  })

  it('sem coluna title, se a célula de fallback tiver outro cardRole ela não duplica', () => {
    // Regressão: nenhuma coluna é 'title', então a primeira célula visível
    // não-interativa ('name') vira o título por fallback — mas essa mesma
    // coluna está tagueada 'actions'. Sem a exclusão de `title?.id` nos
    // filtros de highlight/actions, 'Maria' renderizaria duas vezes: uma no
    // slot de título, outra na seção de ações.
    const columns: LegacyColumnDef<Row, unknown>[] = [
      { id: 'name', header: 'Nome', cell: ({ row }) => row.original.name, meta: { cardRole: 'actions' } },
      { id: 'status', header: 'Status', cell: ({ row }) => row.original.status, meta: { cardRole: 'highlight' } },
    ]
    renderWithLocation(<Harness columns={columns} />)
    expect(screen.getAllByText('Maria')).toHaveLength(1)
    expect(screen.getAllByText('Ativo')).toHaveLength(1)
  })

  it('clique no card chama onRowClick, clique num botão interno não', () => {
    const onRowClick = vi.fn()
    renderWithLocation(<Harness onRowClick={onRowClick} />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(onRowClick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Maria'))
    expect(onRowClick).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', name: 'Maria' }),
    )
  })
})
