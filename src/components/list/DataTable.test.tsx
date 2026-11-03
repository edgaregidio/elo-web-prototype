import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @tanstack/react-table is on v9 here; DataTable re-exports the v8-shaped
// `ColumnDef<TData, TValue>` from the official legacy compatibility bridge
// (see the comment in DataTable.tsx) so column defs stay two-generic.
import { useListState } from '../../hooks/use-list-state'
import { DataTable, type ColumnDef } from './DataTable'
import { renderWithLocation, renderWithProviders, paganaUser } from '../../test/renderWithProviders'
import { useListPreferences } from '../../hooks/use-list-preferences'
import { useMediaQuery } from '../../hooks/use-media-query'

const navigateMock = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('../../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    // Base factory mock: `viewMode` explicitamente 'table' (PP-470) — antes
    // o hook defaultava 'table' internamente quando o campo vinha omitido;
    // agora que `viewMode` pode ser `undefined` de verdade (fallback pra
    // `effectiveViewMode`), este mock precisa dizer 'table' explicitamente
    // pra manter o comportamento padrão (modo tabela) dos testes existentes.
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

vi.mock('../../hooks/use-media-query', () => ({ useMediaQuery: vi.fn(() => false) }))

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
      listId="vouchers"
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

const mount = (ui: React.ReactElement, route?: string) =>
  renderWithProviders(ui, { user: paganaUser(), initialEntries: route ? [route] : undefined })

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
          listId="vouchers"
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
          listId="vouchers"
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

  it('coluna essencial continua visível mesmo com preferência salva ocultando-a', () => {
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: ['name', 'actions'],
      hiddenColumns: ['actions'],
      viewMode: 'table',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'actions', header: 'Ações', cell: () => 'x', meta: { essential: true } },
    ]
    mount(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByText('x')).toBeInTheDocument()
  })

  it('renderiza o botão Colunas e reordenar/ocultar chama setPreference', () => {
    const setPreference = vi.fn()
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'table',
      setPreference,
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByRole('button', { name: /colunas/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
    fireEvent.click(screen.getByRole('checkbox', { name: /nome/i }))
    expect(setPreference).toHaveBeenCalledWith({
      columnOrder: ['name'],
      hiddenColumns: ['name'],
      viewMode: 'table',
    })
  })

  it('editar colunas em modo cards mantém viewMode "cards" (não volta pra tabela)', () => {
    // Regressão (revisão final PP-469): o ColumnsPopover só manda
    // columnOrder/hiddenColumns; sem o DataTable repassar o viewMode atual,
    // a preferência local perdia 'cards' e a tela voltava pra tabela.
    // `mockReturnValue` persistente: abrir o popover re-renderiza o DataTable.
    const setPreference = vi.fn()
    vi.mocked(useListPreferences).mockReturnValue({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'cards',
      setPreference,
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    try {
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
      fireEvent.click(screen.getByRole('checkbox', { name: /nome/i }))
      expect(setPreference).toHaveBeenCalledWith({
        columnOrder: ['name'],
        hiddenColumns: ['name'],
        viewMode: 'cards',
      })
    } finally {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    }
  })

  it('editar colunas sem viewMode explícito salva viewMode undefined (não trava em "table")', () => {
    // Regressão (achado 2, revisão final PP-470): se o usuário nunca usou o
    // toggle Tabela/Cards explicitamente, `rawViewMode` vem `undefined` e
    // `effectiveViewMode` é só o valor CALCULADO pelo dispositivo (sempre
    // 'table' em desktop). Gravar esse calculado como se fosse escolha
    // explícita travaria o celular desse mesmo usuário em modo tabela pra
    // sempre, perdendo o fallback automático de cards abaixo de 640px.
    // `mockReturnValue` persistente: abrir o popover re-renderiza o DataTable.
    const setPreference = vi.fn()
    vi.mocked(useListPreferences).mockReturnValue({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: undefined,
      setPreference,
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    try {
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
      fireEvent.click(screen.getByRole('checkbox', { name: /nome/i }))
      expect(setPreference).toHaveBeenCalledWith(expect.objectContaining({ viewMode: undefined }))
    } finally {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    }
  })

  it('esqueleto de carregamento tem uma célula por coluna VISÍVEL, não por coluna permitida', () => {
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: ['name', 'status'],
      hiddenColumns: ['status'],
      viewMode: 'table',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'status', header: 'Status', cell: () => 'ok' },
    ]
    const { container } = mount(<Harness columns={columns} data={[]} isPending />)
    const skeletonRow = container.querySelector('[data-slot="skeleton-row"]')!
    expect(skeletonRow.querySelectorAll('td')).toHaveLength(1)
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
  })

  it('meta.label dá o rótulo do seletor quando o header não é texto', () => {
    const columns: ColumnDef<Row, unknown>[] = [
      {
        id: 'select',
        header: () => <input type="checkbox" aria-label="todos" />,
        cell: () => null,
        meta: { label: 'Seleção' },
      },
      ...COLUMNS,
    ]
    mount(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /colunas/i }))
    expect(screen.getByRole('checkbox', { name: 'Seleção' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'select' })).not.toBeInTheDocument()
  })

  it('coluna priority "low" ganha hidden lg:table-cell', () => {
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'extra', header: 'Extra', cell: () => 'x', meta: { priority: 'low' } },
    ]
    mount(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByRole('columnheader', { name: 'Extra' })).toHaveClass(
      'hidden',
      'lg:table-cell',
    )
  })

  it('coluna priority "medium" (ou sem priority) ganha hidden md:table-cell', () => {
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'extra', header: 'Extra', cell: () => 'x' },
    ]
    mount(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByRole('columnheader', { name: 'Extra' })).toHaveClass(
      'hidden',
      'md:table-cell',
    )
  })

  it('coluna essential nunca ganha classe de ocultação, mesmo com priority "low"', () => {
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'extra', header: 'Extra', cell: () => 'x', meta: { essential: true, priority: 'low' } },
    ]
    mount(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />)
    const header = screen.getByRole('columnheader', { name: 'Extra' })
    expect(header).not.toHaveClass('hidden')
  })

  it('esqueleto de carregamento aplica a mesma classe de prioridade que a linha real', () => {
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'extra', header: 'Extra', cell: () => 'x', meta: { priority: 'low' } },
    ]
    const { container } = mount(<Harness columns={columns} data={[]} isPending />)
    const skeletonCell = container.querySelector('[data-slot="skeleton-row"] td:last-child')
    expect(skeletonCell).toHaveClass('hidden', 'lg:table-cell')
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
      mount(<Harness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        anchorNode: row().firstChild,
      } as unknown as Selection)
      fireEvent.click(row())
      expect(onRowClick).not.toHaveBeenCalled()
    })

    it('clique num controle marcado data-row-passthrough (selo com dica) abre a linha', () => {
      const onRowClick = vi.fn()
      const columns: ColumnDef<Row, unknown>[] = [
        ...COLUMNS,
        {
          id: 'badge',
          header: 'Selo',
          cell: () => (
            <button type="button" data-row-passthrough>
              Selo
            </button>
          ),
        },
      ]
      mount(
        <Harness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} columns={columns} />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Selo' }))
      expect(onRowClick).toHaveBeenCalledWith({ id: '1', name: 'Maria' })
    })

    it('passthrough dentro de uma célula blindada (data-row-ignore) continua blindado', () => {
      const onRowClick = vi.fn()
      const columns: ColumnDef<Row, unknown>[] = [
        ...COLUMNS,
        {
          id: 'badge',
          header: 'Selo',
          cell: () => (
            <span data-row-ignore>
              <button type="button" data-row-passthrough>
                Selo
              </button>
            </span>
          ),
        },
      ]
      mount(
        <Harness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} columns={columns} />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Selo' }))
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

  it('alterna pra modo cards e renderiza ListCard em vez da tabela', () => {
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'cards',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('Maria')).toBeInTheDocument()
  })

  it('clicar em "Cards" carrega o columnOrder/hiddenColumns JÁ editados (otimistas), não um default parado no tempo', () => {
    // Simula um usuário que acabou de ocultar "name" (uma edição ainda só
    // local/otimista, PP-468) e então clica em "Cards" no mesmo render — o
    // toggle não pode reverter essa edição nem mandar um columnOrder velho.
    const setPreference = vi.fn()
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: ['name', 'actions'],
      hiddenColumns: ['name'],
      viewMode: 'table',
      setPreference,
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    const columns: ColumnDef<Row, unknown>[] = [
      ...COLUMNS,
      { id: 'actions', header: 'Ações', cell: () => 'x', meta: { essential: true } },
    ]
    mount(<Harness columns={columns} data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
    expect(setPreference).toHaveBeenCalledWith({
      columnOrder: ['name', 'actions'],
      hiddenColumns: ['name'],
      viewMode: 'cards',
    })
  })

  it('em modo cards, o select "Ordenar por" chama list.toggleSort e reflete o novo sort', () => {
    // `list.toggleSort` dispara uma navegação real (via `useListState`'s
    // `useSearchParams`), re-renderizando `DataTable` e chamando
    // `useListPreferences` de novo — `mockReturnValueOnce` só cobre a
    // PRIMEIRA chamada, e essa segunda cairia no mock padrão do topo do
    // arquivo (sem `viewMode`), fazendo o componente voltar pro modo tabela
    // e desmontar o `<select>` no meio do teste. `mockReturnValue`
    // (persistente) mantém 'cards' em toda chamada; desfeito no fim do
    // teste pra não vazar pros testes seguintes do arquivo.
    vi.mocked(useListPreferences).mockReturnValue({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'cards',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    try {
      // `Harness` fixa `defaultSort: 'name'` (usado por outros testes da
      // suíte), o que deixaria `list.sort` já em `'name'` neste teste e
      // mascararia o round-trip abaixo. Harness dedicado, sem `defaultSort`,
      // pra `list.sort` começar de fato indefinido.
      function SortHarness() {
        const list = useListState({ filters: [] })
        return (
          <DataTable
            columns={COLUMNS}
            listId="vouchers"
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
      mount(<SortHarness />)
      const select = screen.getByLabelText('Ordenar por') as HTMLSelectElement
      expect(select.value).toBe('') // `list.sort` começa indefinido — nada selecionado
      fireEvent.change(select, { target: { value: 'name' } })
      // `list` vem do `useListState` real dentro do `SortHarness` (não
      // mockado) — o `<select>`'s `value` é controlado por `list.sort`
      // (`DataTable.tsx`'s `value={(list.sort ?? '').replace(/^-/, '')}`),
      // então depois do `onChange` chamar `list.toggleSort('name')`, o
      // PRÓPRIO select re-renderiza com `value="name"` — provando o
      // round-trip onChange→toggleSort→sort→select de dentro do componente,
      // sem precisar inspecionar a URL por fora.
      expect(select.value).toBe('name')
    } finally {
      // Restaura o mock padrão (modo tabela) pros testes seguintes do
      // arquivo, mesmo se uma asserção acima falhar.
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    }
  })

  it('tela pequena sem preferência salva: cai em cards automaticamente', () => {
    vi.mocked(useMediaQuery).mockReturnValueOnce(true)
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: undefined,
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('Maria')).toBeInTheDocument()
  })

  it('tela pequena com viewMode explicitamente salvo como "table": respeita a escolha', () => {
    vi.mocked(useMediaQuery).mockReturnValueOnce(true)
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'table',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
  })

  it('tela larga sem preferência salva: fica em tabela (não força cards)', () => {
    vi.mocked(useMediaQuery).mockReturnValueOnce(false)
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: undefined,
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
  })

  it('toolbar quebra linha (flex-wrap) em vez de espremer', () => {
    const { container } = mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    const toolbar = container.querySelector('.flex.flex-wrap.items-center.justify-between')
    expect(toolbar).not.toBeNull()
  })

  it('tela pequena com OUTRA preferência salva (columnOrder) mas viewMode nunca escolhido: cai em cards do mesmo jeito', () => {
    // Diferente do "sem preferência salva" de cima: aqui JÁ existe uma linha
    // salva pra esta lista (colunas editadas), mas especificamente o viewMode
    // nunca foi tocado — `rawViewMode` continua `undefined`, e o fallback
    // automático tem que valer do mesmo jeito (PP-470, Review Focus).
    vi.mocked(useMediaQuery).mockReturnValueOnce(true)
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: ['name', 'actions'],
      hiddenColumns: ['actions'],
      viewMode: undefined,
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('clicar em "Tabela" numa tela pequena grava viewMode: "table" explícito (não some em undefined)', () => {
    // A ESCRITA do toggle tem que carregar um valor concreto mesmo quando o
    // modo atual (auto-decidido por tela pequena) é cards — clicar "Tabela"
    // nunca pode gravar `undefined` de volta (isso reabriria o fallback
    // automático na próxima vez, ao invés de fixar a escolha do usuário).
    const setPreference = vi.fn()
    vi.mocked(useMediaQuery).mockReturnValueOnce(true)
    vi.mocked(useListPreferences).mockReturnValueOnce({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: undefined, // auto-decidido como cards pela tela pequena, nunca escolhido
      setPreference,
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    mount(<Harness data={[{ id: '1', name: 'Maria' }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tabela' }))
    expect(setPreference).toHaveBeenCalledWith(expect.objectContaining({ viewMode: 'table' }))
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
      listId="vouchers"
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
      listId="vouchers"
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

/** Like `mount`, but also exposes the router's real, committed location —
 * needed to prove a click on the `<Link>` cell causes real navigation
 * (react-router's own click handling, not DataTable's row handler). */
const mountTracked = (ui: React.ReactElement, route?: string) =>
  renderWithLocation(ui, { user: paganaUser(), initialEntries: route ? [route] : undefined })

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

    it('clicar no Link navega de verdade via react-router (o handler do tr não duplica a navegação)', () => {
      const { location } = mountTracked(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />, '/')
      fireEvent.click(screen.getByRole('link', { name: 'Maria' }))
      expect(location().pathname).toBe('/parceiros/1')
      // Sem `?empresa` (PP-101, revisão #88, achado 7 do round 2):
      // `getRowHref` vai como veio, e é o `WorkContextProvider` — não este
      // componente genérico de tabela — quem restaura a empresa validada.
      expect(location().search).toBe('')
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

    // PP-101, revisão #88, achado 3 do round 2: no `<a>` da própria célula,
    // Shift+clique abre uma janela nova (comportamento nativo do navegador).
    // Sem tratar o modificador aqui, o resto da linha navegava na MESMA aba
    // para o mesmo gesto — o mesmo clique dando resultados diferentes
    // conforme a célula.
    it('Shift+click em outra célula abre nova aba e não navega in-app, como o Link faria', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByText('Cidade X').closest('td')!, { shiftKey: true })
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    // PP-101, revisão #88, achado 1 do round 3: o `fireEvent.click` do jsdom
    // não muda a seleção, então o teste acima passava mesmo sem tratar os
    // modificadores ANTES da guarda de seleção. Num navegador de verdade, o
    // próprio `mousedown` com Shift (ou Ctrl no Firefox) deixa uma seleção
    // não colapsada na linha antes do `click` — simulado aqui mockando
    // `getSelection`, como os outros testes de seleção desta suíte.
    it('Shift+click ainda abre nova aba mesmo com uma seleção de texto já aberta na linha', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        anchorNode: td.firstChild,
      } as unknown as Selection)

      fireEvent.click(td, { shiftKey: true })
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    // PP-101, revisão #88, achado 2 do round 3: Alt+clique não espelha o
    // Link (no `<a>` nativo ele baixa o destino ou não faz nada especial,
    // nunca abre aba) — navega in-app como um clique simples.
    it('Alt+click em outra célula navega in-app, não abre nova aba', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent.click(screen.getByText('Cidade X').closest('td')!, { altKey: true })
      expect(navigateMock).toHaveBeenCalledWith('/parceiros/1')
      expect(window.open).not.toHaveBeenCalled()
    })

    it('clique do meio (auxclick, button 1) em outra célula abre nova aba com noopener', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      fireEvent(
        screen.getByText('Cidade X').closest('td')!,
        new MouseEvent('auxclick', { bubbles: true, button: 1 }),
      )
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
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

    // PP-101, revisão #88, achado 2 do round 2: ao contrário do botão
    // primário, o `mousedown` do meio NÃO colapsa uma seleção já existente —
    // então uma seleção deixada por um arraste anterior (botão esquerdo)
    // nunca termina por causa do clique do meio, e bloqueá-lo pela mesma
    // guarda do click deixava o clique do meio sempre mudo quando havia
    // qualquer texto selecionado na linha, mesmo sem relação com o gesto.
    it('clique do meio abre nova aba mesmo com uma seleção de texto já aberta na linha (ao contrário do click primário)', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        anchorNode: td.firstChild,
      } as unknown as Selection)

      fireEvent(td, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
      expect(window.open).toHaveBeenCalledWith('/parceiros/1', '_blank', 'noopener')
    })

    it('mousedown do meio previne o default mesmo com uma seleção de texto já aberta na linha', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} />)
      const td = screen.getByText('Cidade X').closest('td')!
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        anchorNode: td.firstChild,
      } as unknown as Selection)

      const event = new MouseEvent('mousedown', { bubbles: true, button: 1, cancelable: true })
      fireEvent(td, event)
      expect(event.defaultPrevented).toBe(true)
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
          listId="vouchers"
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

    // PP-101, revisão #88, achado 4 do round 2: `onClick` do React não
    // dispara no clique do meio, então sem um `onAuxClick` próprio no Link a
    // notificação sumia justo no gesto mais comum de "abrir em nova aba",
    // só na célula do Link — o resto da linha já chama `onRowClick` no
    // auxclick da própria linha (`handleRowAuxClick`).
    it('clique do meio no próprio Link também chama onRowClick', () => {
      mount(<LinkHarness data={[{ id: '1', name: 'Maria' }]} onRowClick={onRowClick} />)
      fireEvent(
        screen.getByRole('link', { name: 'Maria' }),
        new MouseEvent('auxclick', { bubbles: true, button: 1 }),
      )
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
