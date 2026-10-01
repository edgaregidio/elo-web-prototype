import { useEffect } from 'react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLocation } from 'react-router-dom'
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
const onCheckboxChange = vi.fn()
const onRowClick = vi.fn()

// Column 0 ('name') is the row-link cell by default. The rest give each
// review finding (I3's widened exclusion list, I4's text-selection guard,
// I1's "click elsewhere in the row still navigates") a concrete non-link
// target to click on.
const columnsWithExtras: ColumnDef<Row, unknown>[] = [
  ...COLUMNS,
  {
    id: 'city',
    header: 'Cidade',
    cell: () => 'Cidade X',
  },
  {
    id: 'select',
    header: 'Selecionar',
    cell: ({ row }) => (
      <label>
        <input type="checkbox" onChange={() => onCheckboxChange(row.original.id)} />
        Selecionar
      </label>
    ),
  },
  {
    id: 'ignored',
    header: 'Ignorado',
    cell: () => <span data-row-ignore>não navega</span>,
  },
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

function LinkHarness(props: {
  data: Row[]
  onRowClick?: (row: Row) => void
  rowLinkColumnId?: string
}) {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={columnsWithExtras}
      data={props.data}
      total={props.data.length}
      list={list}
      isPending={false}
      isError={false}
      onRetry={() => {}}
      emptyMessage="Nenhum registro com esses filtros."
      getRowHref={(row) => `/parceiros/${row.id}`}
      onRowClick={props.onRowClick}
      rowLinkColumnId={props.rowLinkColumnId}
    />
  )
}

const onInnerButton = vi.fn()

const COLUMNS_WITH_BUTTON: ColumnDef<Row, unknown>[] = [
  ...COLUMNS,
  {
    id: 'actions',
    header: 'Ações',
    cell: () => (
      <button type="button" onClick={onInnerButton}>
        Ação
      </button>
    ),
  },
]

function OnlyClickHarness(props: { withButton?: boolean } = {}) {
  const list = useListState({ filters: [], defaultSort: 'name' })
  return (
    <DataTable
      columns={props.withButton ? COLUMNS_WITH_BUTTON : COLUMNS}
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

/** Reports every location the router commits, mirroring routes.test.tsx's probe. */
function LocationProbe({
  onLocation,
}: {
  onLocation: (location: { pathname: string; search: string }) => void
}) {
  const location = useLocation()
  useEffect(
    () => onLocation({ pathname: location.pathname, search: location.search }),
    [location, onLocation],
  )
  return null
}

/** Like `mount`, but also exposes the router's real, committed location —
 * needed to prove a click on the `<Link>` cell causes real navigation
 * (react-router's own click handling, not DataTable's row handler). */
function mountTracked(ui: React.ReactElement, route?: string) {
  let current: { pathname: string; search: string } | undefined
  const onLocation = (location: { pathname: string; search: string }) => {
    current = location
  }
  const result = renderWithProviders(
    <>
      {ui}
      <LocationProbe onLocation={onLocation} />
    </>,
    { user: paganaUser(), route },
  )
  return {
    ...result,
    location: () => {
      if (!current) throw new Error('LocationProbe não montou')
      return current
    },
  }
}

describe('DataTable: navegação por linha (PP-101, revisão)', () => {
  beforeEach(() => {
    vi.spyOn(window, 'open').mockImplementation(() => null)
  })

  afterEach(() => {
    // `restoreAllMocks` only un-spies `vi.spyOn` targets (window.open,
    // window.getSelection); plain `vi.fn()` mocks (onEdit/onRowClick/
    // onCheckboxChange/navigateMock) need `clearAllMocks` too, or their
    // call history leaks into the next test.
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  describe('I1 — Link real na primeira célula; tr mantém semântica de tabela', () => {
    it('a célula do link renderiza um <a href> de verdade (não role=link no tr)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const link = screen.getByRole('link', { name: 'Maria' })
      expect(link.tagName).toBe('A')
      expect(link).toHaveAttribute('href', '/parceiros/1')
    })

    it('o <tr> não tem role nem tabIndex quando getRowHref está definido', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const linkRow = screen.getByText('Maria').closest('tr')!
      expect(linkRow).not.toHaveAttribute('role')
      expect(linkRow).not.toHaveAttribute('tabindex')
    })

    it('o <tr> não tem role nem tabIndex sem getRowHref/onRowClick', () => {
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
      const plainRow = screen.getByText('Maria').closest('tr')!
      expect(plainRow).not.toHaveAttribute('role')
      expect(plainRow).not.toHaveAttribute('tabindex')
    })

    it('clicar no Link navega de verdade via react-router e mantém ?empresa= (o handler do tr não duplica a navegação)', () => {
      const { location } = mountTracked(
        <LinkHarness data={[{ id: '1', name: 'Maria' }]} />,
        '/?empresa=c1',
      )
      fireEvent.click(screen.getByRole('link', { name: 'Maria' }))
      expect(location().pathname).toBe('/parceiros/1')
      expect(location().search).toBe('?empresa=c1')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    // jsdom does not implement a real browser's default action of turning
    // Enter-on-a-focused-anchor into a click — that is native <a href>
    // behavior, not something this component (or React) simulates. Asserting
    // the rendered element really is a focusable `<a href>` is the
    // observable precondition for that native behavior to fire in a browser.
    it('o Link é um <a href> focável (Enter nativo do navegador o ativa)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const link = screen.getByRole('link', { name: 'Maria' })
      link.focus()
      expect(link).toHaveFocus()
    })

    it('rowLinkColumnId escolhe outra coluna para hospedar o Link', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} rowLinkColumnId="city" />)
      expect(screen.getByRole('link', { name: 'Cidade X' })).toHaveAttribute('href', '/parceiros/1')
      expect(screen.getByText('Maria').closest('a')).toBeNull()
    })

    it('clique em qualquer outro <td> da linha também navega (in-app)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByText('Cidade X').closest('td')!)
      expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
    })

    it('Ctrl+click em outra célula abre nova aba e não navega in-app', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByText('Cidade X').closest('td')!, { ctrlKey: true })
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('Meta+click (Cmd) em outra célula abre nova aba e não navega in-app', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByText('Cidade X').closest('td')!, { metaKey: true })
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('clique do meio (auxclick, button 1) em outra célula abre nova aba com noopener e mantém ?empresa=', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />, '/?empresa=c1')
      fireEvent(
        screen.getByText('Cidade X').closest('td')!,
        new MouseEvent('auxclick', { bubbles: true, button: 1 }),
      )
      expect(window.open).toHaveBeenCalledWith('/parceiros/1?empresa=c1', '_blank', 'noopener')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('mousedown do meio em outra célula previne o default (evita autoscroll)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      const event = new MouseEvent('mousedown', { bubbles: true, button: 1, cancelable: true })
      fireEvent(td, event)
      expect(event.defaultPrevented).toBe(true)
    })
  })

  describe('I3 — descendentes interativos são ignorados pelo click/auxclick da linha', () => {
    it('click num botão interno roda o handler do botão e não navega', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
      expect(onEdit).toHaveBeenCalledWith('1')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('click num <label> que envolve um checkbox não navega', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      // Query via o checkbox e o label que o envolve: o cabeçalho da coluna
      // usa o mesmo texto ("Selecionar"), então getByText('Selecionar')
      // sozinho é ambíguo (bate no <th> e no <label>).
      const label = screen.getByRole('checkbox').closest('label')!
      fireEvent.click(label)
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('click num elemento com data-row-ignore não navega', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByText('não navega'))
      expect(navigateMock).not.toHaveBeenCalled()
    })
  })

  describe('guarda de interativos limitada à linha (PP-101, revisão #88)', () => {
    it('DataTable dentro de um role="dialog": clique numa célula comum ainda navega', () => {
      mount(
        <div role="dialog">
          <LinkHarness data={[{ id: '1', name: 'Maria' }]} />
        </div>,
      )
      fireEvent.click(screen.getByText('Cidade X').closest('td')!)
      expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
    })

    it('DataTable dentro de um data-row-ignore: clique do meio numa célula comum abre nova aba', () => {
      mount(
        <div data-row-ignore>
          <LinkHarness data={[{ id: '1', name: 'Maria' }]} />
        </div>,
      )
      fireEvent(
        screen.getByText('Cidade X').closest('td')!,
        new MouseEvent('auxclick', { bubbles: true, button: 1 }),
      )
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
    })
  })

  describe('I4 — seleção de texto não navega', () => {
    it('um click que encerra uma seleção de texto (não colapsada, âncora dentro da linha) não navega', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        anchorNode: td.firstChild,
      } as unknown as Selection)

      fireEvent.click(td)
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('clique do meio que encerra uma seleção de texto na linha também não abre nova aba (mesma guarda do click)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        anchorNode: td.firstChild,
      } as unknown as Selection)

      fireEvent(td, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
      expect(window.open).not.toHaveBeenCalled()
    })

    it('uma seleção colapsada (sem arrasto de texto) navega normalmente', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: true,
        anchorNode: td.firstChild,
      } as unknown as Selection)

      fireEvent.click(td)
      expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
    })
  })

  describe('escolha da célula do Link (PP-101, revisão #88)', () => {
    function PickHarness(props: { columns: ColumnDef<Row, unknown>[]; rowLinkColumnId?: string }) {
      const list = useListState({ filters: [], defaultSort: 'name' })
      return (
        <DataTable
          columns={props.columns}
          data={[{ id: '1', name: 'Maria' }]}
          total={1}
          list={list}
          isPending={false}
          isError={false}
          onRetry={() => {}}
          emptyMessage="Nenhum registro."
          getRowHref={(row) => `/parceiros/${row.id}`}
          rowLinkColumnId={props.rowLinkColumnId}
        />
      )
    }

    it('rowLinkColumnId de uma coluna oculta por permissão: o Link cai na primeira coluna visível e avisa em dev', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const columns: ColumnDef<Row, unknown>[] = [
        ...COLUMNS,
        {
          id: 'audit',
          header: 'Auditoria',
          cell: () => 'restrito',
          meta: { requires: 'canViewAudit' },
        },
      ]
      mount(<PickHarness columns={columns} rowLinkColumnId="audit" />)
      expect(screen.getByRole('link', { name: 'Maria' })).toHaveAttribute('href', '/parceiros/1')
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('rowLinkColumnId "audit"'))
    })

    it('primeira coluna marcada como interactive não hospeda o Link (sem checkbox dentro de <a>)', () => {
      const columns: ColumnDef<Row, unknown>[] = [
        {
          id: 'select',
          header: 'Selecionar',
          cell: () => <input type="checkbox" aria-label="Selecionar linha" />,
          meta: { interactive: true },
        },
        ...COLUMNS,
      ]
      mount(<PickHarness columns={columns} />)
      expect(screen.getByRole('checkbox').closest('a')).toBeNull()
      expect(screen.getByRole('link', { name: 'Maria' })).toHaveAttribute('href', '/parceiros/1')
    })
  })

  describe('getRowHref + onRowClick juntos: onRowClick roda antes de navegar (PP-101, revisão #88)', () => {
    it('clique numa célula comum chama onRowClick e depois navega', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      fireEvent.click(screen.getByText('Cidade X').closest('td')!)
      expect(onRowClick).toHaveBeenCalledWith({ id: '1', name: 'Maria' })
      expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
      expect(onRowClick.mock.invocationCallOrder[0]).toBeLessThan(
        navigateMock.mock.invocationCallOrder[0],
      )
    })

    it('Ctrl+clique e clique do meio também chamam onRowClick antes de abrir a aba', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      const td = screen.getByText('Cidade X').closest('td')!
      fireEvent.click(td, { ctrlKey: true })
      fireEvent(td, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
      expect(onRowClick).toHaveBeenCalledTimes(2)
      expect(window.open).toHaveBeenCalledTimes(2)
    })

    it('clique no próprio Link também chama onRowClick (uma vez só)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      fireEvent.click(screen.getByRole('link', { name: 'Maria' }))
      expect(onRowClick).toHaveBeenCalledTimes(1)
    })
  })

  describe('onRowClick (sem getRowHref): só mouse, sem teclado na linha', () => {
    it('click na linha chama onRowClick', () => {
      mount(<OnlyClickHarness />)
      fireEvent.click(screen.getByText('Maria').closest('tr')!)
      expect(onRowClick).toHaveBeenCalledWith({ id: '1', name: 'Maria' })
    })

    it('click num botão interno roda o botão e não chama onRowClick', () => {
      mount(<OnlyClickHarness withButton />)
      fireEvent.click(screen.getByRole('button', { name: 'Ação' }))
      expect(onInnerButton).toHaveBeenCalledTimes(1)
      expect(onRowClick).not.toHaveBeenCalled()
    })

    it('Enter na linha não chama onRowClick (sem handler de teclado nesse modo)', () => {
      mount(<OnlyClickHarness />)
      fireEvent.keyDown(screen.getByText('Maria').closest('tr')!, { key: 'Enter' })
      expect(onRowClick).not.toHaveBeenCalled()
    })
  })
})
