import { screen, fireEvent } from '@testing-library/react'
import {
  getCoreRowModel,
  useLegacyTable as useReactTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => row.original.status,
    meta: { cardRole: 'highlight' },
  },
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
  return (
    <ListCard row={table.getRowModel().rows[0]} onRowClick={onRowClick} getRowHref={getRowHref} />
  )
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
      {
        id: 'name',
        header: 'Nome',
        cell: ({ row }) => row.original.name,
        meta: { cardRole: 'actions' },
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => row.original.status,
        meta: { cardRole: 'highlight' },
      },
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
    expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1', name: 'Maria' }))
  })

  describe('revisão final PP-469', () => {
    afterEach(() => vi.restoreAllMocks())

    it('com getRowHref, o título é um <a href> real (alcançável por teclado)', () => {
      renderWithLocation(<Harness getRowHref={(r) => `/pessoas/${r.id}`} />)
      const link = screen.getByRole('link', { name: 'Maria' })
      expect(link).toHaveAttribute('href', '/pessoas/1')
    })

    it('clicar no Link do título navega uma vez só (o card não duplica)', () => {
      const onRowClick = vi.fn()
      const { location } = renderWithLocation(
        <Harness onRowClick={onRowClick} getRowHref={(r) => `/pessoas/${r.id}`} />,
      )
      fireEvent.click(screen.getByRole('link', { name: 'Maria' }))
      expect(location().pathname).toBe('/pessoas/1')
      expect(onRowClick).toHaveBeenCalledTimes(1)
    })

    it('com getRowHref, Ctrl+clique no corpo do card abre nova aba e não navega in-app', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      const { location } = renderWithLocation(<Harness getRowHref={(r) => `/pessoas/${r.id}`} />)
      const before = location().pathname
      fireEvent.click(screen.getByText('maria@x.com'), { ctrlKey: true })
      expect(open).toHaveBeenCalledWith('/pessoas/1', '_blank', 'noopener')
      expect(location().pathname).toBe(before)
    })

    it.each([
      ['Ctrl', { ctrlKey: true }],
      ['Cmd', { metaKey: true }],
      ['Shift', { shiftKey: true }],
      ['Alt', { altKey: true }],
      ['botão do meio', { button: 1 }],
    ])('sem getRowHref, %s+clique no card NÃO chama onRowClick', (_nome, init) => {
      const onRowClick = vi.fn()
      renderWithLocation(<Harness onRowClick={onRowClick} />)
      fireEvent.click(screen.getByText('Maria'), init)
      expect(onRowClick).not.toHaveBeenCalled()
    })

    it('célula meta.interactive (sem cardRole) fica numa área data-row-ignore e não navega', () => {
      const onRowClick = vi.fn()
      const columns: LegacyColumnDef<Row, unknown>[] = [
        {
          id: 'select',
          header: 'Seleção',
          cell: () => (
            <span data-testid="select-cell">
              <input type="checkbox" aria-label="Selecionar Maria" />
            </span>
          ),
          meta: { interactive: true },
        },
        ...BASE_COLUMNS,
      ]
      const { location } = renderWithLocation(
        <Harness
          columns={columns}
          onRowClick={onRowClick}
          getRowHref={(r) => `/pessoas/${r.id}`}
        />,
      )
      const before = location().pathname
      const cell = screen.getByTestId('select-cell')
      expect(cell.closest('[data-row-ignore]')).not.toBeNull()
      // Clique perto do checkbox (no wrapper, não no input) — o caso do PP-101.
      fireEvent.click(cell)
      expect(onRowClick).not.toHaveBeenCalled()
      expect(location().pathname).toBe(before)
    })

    it('campo secundário com header texto mostra o rótulo junto do valor', () => {
      const columns: LegacyColumnDef<Row, unknown>[] = [
        ...BASE_COLUMNS,
        { id: 'vouchers', header: 'Vouchers', cell: () => '3' },
      ]
      renderWithLocation(<Harness columns={columns} />)
      const value = screen.getByText('3')
      expect(value.parentElement).toHaveTextContent('Vouchers')
      expect(screen.getByText('E-mail')).toBeInTheDocument()
    })

    it('campo secundário com header não-texto e sem meta.label mostra só o valor', () => {
      const columns: LegacyColumnDef<Row, unknown>[] = [
        ...BASE_COLUMNS,
        { id: 'flag', header: () => <em>flag</em>, cell: () => 'Sim' },
      ]
      renderWithLocation(<Harness columns={columns} />)
      const value = screen.getByText('Sim')
      expect(value.parentElement).toHaveTextContent(/^Sim$/)
    })
  })
})
