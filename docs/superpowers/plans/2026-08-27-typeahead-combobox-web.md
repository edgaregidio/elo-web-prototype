# Combobox typeahead no voucher-web — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar os 17 selects do `pagana-voucher-web` por um único `Combobox` typeahead,
com busca servida pelo backend nos 11 que carregam da API.

**Architecture:** Um componente `Combobox` sobre `@headlessui/react`, com duas formas de
uso na mesma prop union — `options` para vocabulário fechado, `fetchOptions`/`fetchById`
para o que vem da API. O hook `useSearchableOptions` sobrevive, porque resolve duas coisas
que a Headless UI não cobre: busca com debounce e resolução de id em objeto para o campo em
modo de edição. O `SearchableSelect` é removido.

**Tech Stack:** React 19.2, TypeScript, Vite 7, Tailwind 4.2, TanStack Query 5, Headless UI
2.2.10, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-27-typeahead-combobox-design.md`
Plano irmão (backend): `pagana-catalog-apps/docs/superpowers/plans/2026-08-27-picker-backend-support.md`

## Global Constraints

- Repo `pagana-voucher-web`. Branch a partir de **`origin/develop`**, PR com
  `--base develop`. O default do GitHub é `main` e abre a PR na base errada em silêncio.
- Trabalhar na worktree `.claude/worktrees/combobox-search`, branch
  `feat/combobox-search`. Use sempre `git -C "$WT"` — o cwd do shell volta ao checkout
  principal entre comandos, e um `git add -A` de lá commita trabalho de outra sessão.
- Gate: `npm run lint && npx tsc -b --noEmit && npm run test && npm run build`.
  `npm run format:check` **fica fora** — ele já reprova ~14 arquivos que este plano não
  toca, e incluí-lo deixa o gate vermelho de nascença.
- `vitest` e `build` exigem **duas** variáveis: `VITE_API_URL` e `VITE_API_TIMEOUT_MS`.
  Sem a primeira, o `vite.config.ts` lança e o vitest morre carregando a config — parece
  "0 testes", é crash. Sem a segunda, `config/env.ts` lança na importação.
- `@headlessui/react@2.2.10` já está instalado na worktree (commit `5067da4`).
- Todo texto de interface em português do Brasil, como o resto do app.
- O contrato externo do `Combobox` é sempre `value: string | null` — **o id**, nunca o
  objeto. É o que os formulários e a URL dos filtros já guardam.

## Constantes deste plano

```ts
// src/components/common/Combobox.tsx
export const PICKER_PAGE_SIZE = 20
const SEARCHABLE_THRESHOLD = 8   // acima disso, o modo estático liga a busca sozinho
const DEBOUNCE_MS = 350          // o que use-debounced-value já usa hoje
```

---

### Task 1: `Combobox` em modo estático

O modo mais simples primeiro: opções em memória, sem rede. Ele fixa o visual, o teclado e
os estados que o modo assíncrono vai reaproveitar.

**Files:**
- Create: `src/components/common/Combobox.tsx`
- Create: `src/components/common/Combobox.test.tsx`

**Interfaces:**
- Consumes: `@headlessui/react`, `lucide-react`.
- Produces:
  - `interface ComboboxOption { value: string; label: string; hint?: string }`
  - `const PICKER_PAGE_SIZE = 20`
  - `function Combobox<T>(props): JSX.Element` — nesta tarefa só o ramo estático:
    `{ value, onChange, options, searchable?, placeholder?, id?, disabled?, hasError?, clearable?, size?, emptyMessage? }`

- [ ] **Step 1: Escrever os testes que falham**

```tsx
// src/components/common/Combobox.test.tsx
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Combobox, type ComboboxOption } from './Combobox'

const OPTIONS: ComboboxOption[] = [
  { value: 'COUPLE', label: 'Casal' },
  { value: 'COMPANY', label: 'PJ' },
]

function StaticHarness({ initial = null }: { initial?: string | null }) {
  const [value, setValue] = useState<string | null>(initial)
  return (
    <Combobox value={value} onChange={setValue} options={OPTIONS} placeholder="Todos" />
  )
}

describe('Combobox — modo estático', () => {
  it('mostra o placeholder quando não há valor e o rótulo quando há', () => {
    const { rerender } = render(<StaticHarness />)
    expect(screen.getByRole('combobox')).toHaveValue('')
    expect(screen.getByRole('combobox')).toHaveAttribute('placeholder', 'Todos')

    rerender(<StaticHarness initial="COMPANY" />)
    expect(screen.getByRole('combobox')).toHaveValue('PJ')
  })

  it('abre com seta para baixo e escolhe com Enter', async () => {
    const user = userEvent.setup()
    render(<StaticHarness />)

    await user.click(screen.getByRole('combobox'))
    await user.keyboard('{ArrowDown}{Enter}')

    expect(screen.getByRole('combobox')).toHaveValue('Casal')
  })

  it('filtra em memória ao digitar', async () => {
    const user = userEvent.setup()
    render(<StaticHarness />)

    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'pj')

    expect(screen.getByRole('option', { name: /PJ/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Casal/ })).not.toBeInTheDocument()
  })

  it('limpa o valor pelo botão e devolve null', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Combobox value="COMPANY" onChange={onChange} options={OPTIONS} />)

    await user.click(screen.getByRole('button', { name: 'Limpar seleção' }))

    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('não oferece o botão de limpar quando clearable é falso', () => {
    render(<Combobox value="COMPANY" onChange={vi.fn()} options={OPTIONS} clearable={false} />)
    expect(screen.queryByRole('button', { name: 'Limpar seleção' })).not.toBeInTheDocument()
  })

  it('diz quando não há resultado', async () => {
    const user = userEvent.setup()
    render(<StaticHarness />)

    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'zzz')

    expect(screen.getByText('Nenhum resultado encontrado.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

```bash
WT=/Users/hugoseabra/Dropbox2/Dropbox/DevProjects/Pagana/repos/platform/pagana-voucher-web/.claude/worktrees/combobox-search
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/components/common/Combobox.test.tsx
```

Esperado: FAIL — `Failed to resolve import "./Combobox"`.

- [ ] **Step 3: Implementar o ramo estático**

```tsx
// src/components/common/Combobox.tsx
import {
  Combobox as HuiCombobox,
  ComboboxButton,
  ComboboxInput,
  ComboboxOption as HuiOption,
  ComboboxOptions,
} from '@headlessui/react'
import { ChevronDown, X } from 'lucide-react'
import { useMemo, useState } from 'react'

/** Tamanho de página de todo picker que busca no servidor. */
export const PICKER_PAGE_SIZE = 20

/** Acima disso, o modo estático liga a busca sozinho. */
const SEARCHABLE_THRESHOLD = 8

export interface ComboboxOption {
  value: string
  label: string
  /** Texto secundário à direita — tipo, cidade, categoria. */
  hint?: string
}

export interface ComboboxBaseProps {
  id?: string
  value: string | null
  onChange: (value: string | null) => void
  placeholder?: string
  disabled?: boolean
  hasError?: boolean
  /** Filtro é limpável; campo obrigatório de formulário não é. */
  clearable?: boolean
  /** `md` para formulário (h-12), `sm` para filtro e rodapé de tabela (h-11). */
  size?: 'md' | 'sm'
  emptyMessage?: string
}

export interface ComboboxStaticProps extends ComboboxBaseProps {
  options: ComboboxOption[]
  /** Padrão: liga sozinho acima de SEARCHABLE_THRESHOLD opções. */
  searchable?: boolean
}

const SIZE_CLASS = { md: 'h-12', sm: 'h-11' } as const

/**
 * A mesma pintura dos `<input>`/`<select>` nativos que este componente
 * substitui — a altura é fixa em TODO estado, que é justamente o que o
 * `SearchableSelect` não fazia: ele trocava entre input solto, parágrafo de
 * carregamento e caixa com "Trocar", e o layout saltava a cada troca.
 */
function inputClass(size: 'md' | 'sm', hasError: boolean): string {
  return [
    SIZE_CLASS[size],
    'w-full rounded-xl border bg-input pl-4 pr-16 text-sm text-text-base',
    'outline-none transition-all disabled:opacity-50',
    hasError ? 'border-red-300 focus:border-red-400' : 'border-border focus:border-primary',
  ].join(' ')
}

export function Combobox({
  id,
  value,
  onChange,
  options,
  searchable,
  placeholder = 'Selecione...',
  disabled = false,
  hasError = false,
  clearable = true,
  size = 'md',
  emptyMessage = 'Nenhum resultado encontrado.',
}: ComboboxStaticProps) {
  const [query, setQuery] = useState('')
  const isSearchable = searchable ?? options.length > SEARCHABLE_THRESHOLD

  const selected = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  )

  const visible = useMemo(() => {
    if (!isSearchable || query.trim() === '') return options
    const term = query.trim().toLowerCase()
    return options.filter((option) => option.label.toLowerCase().includes(term))
  }, [options, query, isSearchable])

  return (
    <HuiCombobox
      value={selected}
      onChange={(option: ComboboxOption | null) => onChange(option?.value ?? null)}
      onClose={() => setQuery('')}
      disabled={disabled}
      immediate
      virtual={undefined}
    >
      <div className="relative">
        <ComboboxInput
          id={id}
          className={inputClass(size, hasError)}
          placeholder={placeholder}
          displayValue={(option: ComboboxOption | null) => option?.label ?? ''}
          onChange={(event) => setQuery(event.target.value)}
          readOnly={!isSearchable}
        />
        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {clearable && value && (
            <button
              type="button"
              aria-label="Limpar seleção"
              disabled={disabled}
              onClick={() => {
                setQuery('')
                onChange(null)
              }}
              className="p-1 text-text-muted hover:text-text-base cursor-pointer disabled:opacity-50"
            >
              <X size={14} />
            </button>
          )}
          <ComboboxButton className="p-1 text-text-muted cursor-pointer">
            <ChevronDown size={16} />
          </ComboboxButton>
        </div>
      </div>

      <ComboboxOptions
        anchor="bottom start"
        className="z-50 w-[var(--input-width)] max-h-60 overflow-y-auto rounded-xl border border-border bg-card shadow-lg empty:invisible"
      >
        {visible.length === 0 ? (
          <p className="p-3 text-xs font-semibold text-text-muted">{emptyMessage}</p>
        ) : (
          visible.map((option) => (
            <HuiOption
              key={option.value}
              value={option}
              className="flex items-center justify-between px-4 py-2.5 cursor-pointer data-focus:bg-primary/5"
            >
              <span className="text-sm font-bold text-text-base">{option.label}</span>
              {option.hint && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  {option.hint}
                </span>
              )}
            </HuiOption>
          ))
        )}
      </ComboboxOptions>
    </HuiCombobox>
  )
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/components/common/Combobox.test.tsx
```

Esperado: PASS nos seis testes.

Se `getByRole('combobox')` não achar nada, confira qual `role` a versão instalada põe no
`ComboboxInput` — leia o DOM com `screen.debug()` e ajuste a consulta ao que a biblioteca
emite, **não** force um `role` na marcação para o teste passar.

- [ ] **Step 5: Commitar**

```bash
git -C "$WT" add src/components/common/Combobox.tsx src/components/common/Combobox.test.tsx
git -C "$WT" commit -m "feat(ui): Combobox typeahead, modo de vocabulario fechado

Altura fixa em todo estado -- o SearchableSelect trocava entre input
solto, paragrafo de carregamento e caixa com Trocar, e o layout saltava."
```

---

### Task 2: `Combobox` em modo assíncrono

**Files:**
- Modify: `src/hooks/use-searchable-options.ts`
- Modify: `src/components/common/Combobox.tsx`
- Modify: `src/components/common/Combobox.test.tsx`
- Modify: `src/hooks/use-searchable-options.test.tsx`

**Interfaces:**
- Consumes: `ComboboxOption`, `PICKER_PAGE_SIZE` (Task 1); `PageResult<T>` de
  `src/types/pagination.types`.
- Produces:
  - `UseSearchableOptionsConfig<T>` ganha `enabled: boolean` obrigatório (hoje é opcional
    e default `true`).
  - `UseSearchableOptionsResult<T>` ganha `isSearching: boolean`, distinto de
    `isLoadingResults`.
  - `Combobox` aceita
    `{ namespace, fetchOptions, fetchById, getId, getLabel, getHint?, onSelectItem? }`.

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar a `src/components/common/Combobox.test.tsx`:

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react'
import type { PageResult } from '../../types/pagination.types'

interface Item { id: string; name: string; kind: string }

const ITEM: Item = { id: 'e1', name: 'GAV Caldas', kind: 'Matriz' }
const pageOf = (items: Item[], total = items.length): PageResult<Item> => ({
  items, total, limit: 20, offset: 0,
})

function renderAsync(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}

describe('Combobox — modo assíncrono', () => {
  it('NÃO busca enquanto o menu está fechado', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(pageOf([ITEM]))
    renderAsync(
      <Combobox<Item>
        namespace="establishments" value={null} onChange={vi.fn()}
        fetchOptions={fetchOptions} fetchById={vi.fn()}
        getId={(i) => i.id} getLabel={(i) => i.name}
      />,
    )

    // Um tick de folga: se houvesse requisição na montagem, ela sairia aqui.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(fetchOptions).not.toHaveBeenCalled()
  })

  it('busca ao abrir e refina com o termo digitado, depois do debounce', async () => {
    const user = userEvent.setup()
    const fetchOptions = vi.fn().mockResolvedValue(pageOf([ITEM]))
    renderAsync(
      <Combobox<Item>
        namespace="establishments" value={null} onChange={vi.fn()}
        fetchOptions={fetchOptions} fetchById={vi.fn()}
        getId={(i) => i.id} getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))
    await waitFor(() => expect(fetchOptions).toHaveBeenCalledWith(''))
    expect(await screen.findByRole('option', { name: /GAV Caldas/ })).toBeInTheDocument()

    await user.type(screen.getByRole('combobox'), 'caldas')
    await waitFor(() => expect(fetchOptions).toHaveBeenCalledWith('caldas'), { timeout: 2000 })
  })

  it('resolve o valor pré-selecionado por fetchById sem o campo sumir', async () => {
    const fetchById = vi.fn().mockResolvedValue(ITEM)
    renderAsync(
      <Combobox<Item>
        namespace="establishments" value="e1" onChange={vi.fn()}
        fetchOptions={vi.fn()} fetchById={fetchById}
        getId={(i) => i.id} getLabel={(i) => i.name}
      />,
    )

    // O campo existe desde o primeiro render — nunca é trocado por um parágrafo.
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('GAV Caldas'))
    expect(fetchById).toHaveBeenCalledWith('e1')
  })

  it('mostra estado recuperável quando o id não resolve', async () => {
    const fetchById = vi.fn().mockRejectedValue(new Error('404'))
    renderAsync(
      <Combobox<Item>
        namespace="establishments" value="sumiu" onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([]))} fetchById={fetchById}
        getId={(i) => i.id} getLabel={(i) => i.name}
      />,
    )

    expect(await screen.findByText(/não encontrado/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Limpar seleção' })).toBeInTheDocument()
  })

  it('avisa quando há mais registros do que a página mostra', async () => {
    const user = userEvent.setup()
    renderAsync(
      <Combobox<Item>
        namespace="establishments" value={null} onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([ITEM], 137))} fetchById={vi.fn()}
        getId={(i) => i.id} getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))
    expect(await screen.findByText(/1 de 137/)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/components/common/Combobox.test.tsx
```

Esperado: FAIL — o `Combobox` atual não aceita `fetchOptions`.

- [ ] **Step 3: Ajustar o hook**

Em `src/hooks/use-searchable-options.ts`, três mudanças. Trocar a interface de config:

```ts
export interface UseSearchableOptionsConfig<T> {
  /** Identifica as query keys deste picker (ex.: 'establishments'). */
  namespace: string
  value: string | null
  onChange: (value: string | null) => void
  fetchOptions: (search: string) => Promise<PageResult<T>>
  fetchById: (id: string) => Promise<T>
  getId: (item: T) => string
  debounceMs?: number
  /**
   * Liga a consulta de LISTA. Amarrado ao menu aberto: sem isso, todo picker
   * da página consulta na montagem, mesmo fechado — o modal de emissão de
   * voucher fazia duas requisições só de existir.
   *
   * A consulta que resolve o VALOR não passa por aqui: o rótulo do item
   * escolhido precisa aparecer com o menu fechado.
   */
  enabled: boolean
}
```

Trocar as duas queries:

```ts
  const selectedQuery = useQuery({
    queryKey: ['searchable-options', namespace, 'byId', value],
    queryFn: () => fetchById(value as string),
    enabled: Boolean(value),
    staleTime: Infinity,
    retry: false,
  })

  const listQuery = useQuery({
    queryKey: ['searchable-options', namespace, 'list', debouncedSearch],
    queryFn: () => fetchOptions(debouncedSearch),
    // `enabled` e NAO `enabled && !value`: num combobox de verdade, abrir com
    // um valor escolhido para trocá-lo é o caso normal, e a lista precisa vir.
    enabled,
  })
```

E acrescentar `isSearching` ao retorno, para separar "buscando" de "não achei":

```ts
  return {
    search,
    setSearch,
    results: listQuery.data?.items ?? [],
    total: listQuery.data?.total ?? 0,
    isLoadingResults: listQuery.isLoading,
    /** Há requisição em curso, inclusive refetch — o vazio ainda não é resposta. */
    isSearching: listQuery.isFetching || search.trim() !== debouncedSearch,
    selectedItem: selectedQuery.data ?? null,
    isResolvingSelected: selectedQuery.isLoading,
    isSelectedError: selectedQuery.isError,
    select,
    clear,
  }
```

Declare `isSearching: boolean` em `UseSearchableOptionsResult<T>`.

- [ ] **Step 4: Acrescentar o ramo assíncrono ao componente**

Em `src/components/common/Combobox.tsx`, renomear a função do Task 1 para
`StaticCombobox` (não exportada), acrescentar `AsyncCombobox` (não exportada) e exportar
um `Combobox` que despacha entre os dois. Os dois ramos compartilham a marcação por uma
`ComboboxView` — extraia o JSX do Task 1 para ela, parametrizada por
`{ options, query, onQueryChange, selected, footer, statusMessage, searchable }`.

```tsx
export interface ComboboxAsyncProps<T> extends ComboboxBaseProps {
  namespace: string
  fetchOptions: (search: string) => Promise<PageResult<T>>
  fetchById: (id: string) => Promise<T>
  getId: (item: T) => string
  getLabel: (item: T) => string
  getHint?: (item: T) => string | undefined
  /** Entrega o item inteiro além do id, para quem precisa dele sem outro round-trip. */
  onSelectItem?: (item: T) => void
}

export type ComboboxProps<T> = ComboboxStaticProps | ComboboxAsyncProps<T>

export function Combobox<T>(props: ComboboxProps<T>) {
  return 'options' in props ? (
    <StaticCombobox {...props} />
  ) : (
    <AsyncCombobox<T> {...props} />
  )
}
```

O `AsyncCombobox` monta `isOpen` com estado próprio, passa `enabled: isOpen` ao hook,
mapeia `results` para `ComboboxOption[]` via `getId`/`getLabel`/`getHint`, e:

- enquanto `isResolvingSelected`, mantém o campo montado e `disabled`, com
  `placeholder="Carregando..."` — **nunca** troca o campo por outro nó;
- quando `value && isSelectedError`, mostra
  `Registro não encontrado (ID: {value.slice(0, 8)}).` abaixo do campo, com o botão
  "Limpar seleção" ativo;
- quando `!isSearching && total > results.length`, mostra no rodapé da lista
  `Mostrando {results.length} de {total}. Digite para refinar a busca.`;
- quando `isSearching`, mostra `Buscando...` **em vez** do texto de vazio, para não piscar
  "não achei" enquanto a requisição corre.

- [ ] **Step 5: Rodar e confirmar que passa**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/components/common/Combobox.test.tsx src/hooks/use-searchable-options.test.tsx
```

Esperado: PASS. `use-searchable-options.test.tsx` vai precisar de `enabled: true` nos
casos existentes, já que a prop passou a ser obrigatória — acrescente onde o TypeScript
apontar.

- [ ] **Step 6: Commitar**

```bash
git -C "$WT" add src/components/common/Combobox.tsx src/components/common/Combobox.test.tsx \
                 src/hooks/use-searchable-options.ts src/hooks/use-searchable-options.test.tsx
git -C "$WT" commit -m "feat(ui): modo assincrono do Combobox, busca so com o menu aberto

A lista deixa de consultar na montagem: todo picker fechado da pagina
disparava requisicao so de existir."
```

---

### Task 3: `ListToolbar` com um só tipo de campo

`AdvancedField` tem hoje `select` e `async-select` como variantes separadas
(`src/components/list/ListToolbar.tsx:13-25`), e cada página escolhe uma. Com um componente
só, a distinção some.

**Files:**
- Modify: `src/components/list/ListToolbar.tsx:13-25` (tipo) e `:115-161` (render)
- Modify: `src/components/list/ListToolbar.test.tsx`

**Interfaces:**
- Consumes: `Combobox`, `ComboboxOption`, `PICKER_PAGE_SIZE` (Tasks 1-2).
- Produces: `AdvancedField` passa a ser
  ```ts
  export type AdvancedField =
    | { type: 'select'; name: string; label: string
        options?: ComboboxOption[]
        searchPlaceholder?: string
        fetchOptions?: (search: string) => Promise<PageResult<ComboboxOption>>
        fetchById?: (value: string) => Promise<ComboboxOption> }
    | { type: 'month' | 'date' | 'text'; name: string; label: string }
  ```
  `options` **ou** o par `fetchOptions`/`fetchById`, nunca os dois. `AsyncChipValue`
  continua exportando o mesmo comportamento e passa a acionar só quando há `fetchById`.

- [ ] **Step 1: Atualizar os testes primeiro**

Em `src/components/list/ListToolbar.test.tsx`, o `FIELDS` do topo já usa
`type: 'select'` com `options` — continua válido. Trocar o caso `async-select` (linha 113)
para o `select` com `fetchOptions`/`fetchById`, e acrescentar:

```tsx
it('trata um campo com fetchOptions como picker que busca no servidor', async () => {
  const user = userEvent.setup()
  const fetchOptions = vi.fn().mockResolvedValue({
    items: [{ value: 'e1', label: 'GAV Caldas' }], total: 1, limit: 20, offset: 0,
  })
  mount([
    {
      type: 'select',
      name: 'establishment',
      label: 'Estabelecimento',
      fetchOptions,
      fetchById: vi.fn().mockResolvedValue({ value: 'e1', label: 'GAV Caldas' }),
    },
  ])

  await user.click(screen.getByRole('button', { name: /Filtros/ }))
  await user.click(screen.getByRole('combobox'))

  expect(await screen.findByRole('option', { name: /GAV Caldas/ })).toBeInTheDocument()
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/components/list/ListToolbar.test.tsx
```

Esperado: FAIL de tipo/render — `async-select` sumiu do union e o campo ainda renderiza
`<select>`.

- [ ] **Step 3: Unificar o tipo e o render**

Substituir o bloco `field.type === 'select' ? (<select …>) : field.type === 'async-select' ? (<SearchableSelect …>) : (<input …>)`
(linhas 123-159) por:

```tsx
              {field.type === 'select' ? (
                field.options ? (
                  <Combobox
                    id={`filter-${field.name}`}
                    size="sm"
                    value={draft[field.name] || null}
                    onChange={(value) => setDraft((d) => ({ ...d, [field.name]: value ?? '' }))}
                    options={field.options}
                    placeholder="Todos"
                  />
                ) : (
                  <Combobox<ComboboxOption>
                    id={`filter-${field.name}`}
                    size="sm"
                    namespace={`filter-${field.name}`}
                    value={draft[field.name] || null}
                    onChange={(value) => setDraft((d) => ({ ...d, [field.name]: value ?? '' }))}
                    fetchOptions={field.fetchOptions!}
                    fetchById={field.fetchById!}
                    getId={(o) => o.value}
                    getLabel={(o) => o.label}
                    placeholder={field.searchPlaceholder ?? `Buscar ${field.label.toLowerCase()}...`}
                  />
                )
              ) : (
                <input
                  id={`filter-${field.name}`}
                  type={field.type}
                  value={draft[field.name] ?? ''}
                  onChange={(e) => setDraft((d) => ({ ...d, [field.name]: e.target.value }))}
                  className={inputClass}
                />
              )}
```

Ajustar `chipLabel` (linha 58-62): `if (field.type === 'select') return field.options ? field.options.find((o) => o.value === value)?.label ?? value : <AsyncChipValue field={field} value={value} />`.
Ajustar a assinatura de `AsyncChipValue` para o tipo unificado e chamar `field.fetchById!`.
Remover o `import { SearchableSelect }`.

- [ ] **Step 4: Rodar e confirmar que passa**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/components/list/ListToolbar.test.tsx
```

- [ ] **Step 5: Commitar**

```bash
git -C "$WT" add src/components/list/ListToolbar.tsx src/components/list/ListToolbar.test.tsx
git -C "$WT" commit -m "refactor(list): AdvancedField com um tipo de select so"
```

---

### Task 4: Migrar os 6 `SearchableSelect` e apagar o componente

**Files:**
- Modify: `src/pages/Users.tsx:227-240`, `src/pages/Benefits.tsx:374-386` e `:508-521`,
  `src/pages/Vouchers.tsx:591-609` e `:614-645`, `src/pages/UserCreatePage.tsx:282-294`
- Delete: `src/components/common/SearchableSelect.tsx`,
  `src/components/common/SearchableSelect.test.tsx`

**Interfaces:**
- Consumes: `Combobox` (Tasks 1-2), `AdvancedField` unificado (Task 3).
- Produces: nenhum símbolo novo. `SearchableSelect` deixa de existir.

- [ ] **Step 1: Trocar os dois campos de filtro**

`Users.tsx:227` — remover `type: 'async-select' as const` e deixar `type: 'select' as const`;
o resto do objeto (`fetchOptions`, `fetchById`, `searchPlaceholder`) fica igual.
`Benefits.tsx:374` — a mesma troca, de `type: 'async-select'` para `type: 'select'`.

- [ ] **Step 2: Trocar os quatro campos de formulário e modal**

Em cada um, trocar o elemento `<SearchableSelect …>` por `<Combobox …>`, renomeando duas
props e acrescentando `size`:

- `searchPlaceholder` → `placeholder`
- `getSecondaryLabel` → `getHint`
- acrescentar `size="md"` (é formulário)
- `emptyMessage` continua com o mesmo nome

`Vouchers.tsx:591` (beneficiário) fica:

```tsx
                <Combobox<Beneficiary>
                  size="md"
                  namespace="issue-beneficiary"
                  value={issueBeneficiary?.id ?? null}
                  onChange={(value) => {
                    if (!value) setIssueBeneficiary(null)
                  }}
                  onSelectItem={setIssueBeneficiary}
                  fetchOptions={(search) =>
                    listBeneficiaries({ search: search || undefined, limit: PICKER_PAGE_SIZE })
                  }
                  fetchById={getBeneficiary}
                  getId={(b) => b.id}
                  getLabel={(b) => b.name}
                  getHint={(b) => BENEFICIARY_KIND_LABELS[b.kind]}
                  placeholder="Buscar beneficiário por nome, e-mail ou telefone..."
                  emptyMessage="Nenhum beneficiário encontrado."
                />
```

Trocar a constante local `ISSUE_PICKER_LIMIT` (`Vouchers.tsx:31`) por `PICKER_PAGE_SIZE`
importado de `../components/common/Combobox`, e remover a declaração local — a spec pede
uma constante só para todo picker.

- [ ] **Step 3: Apagar o `SearchableSelect`**

```bash
git -C "$WT" rm src/components/common/SearchableSelect.tsx src/components/common/SearchableSelect.test.tsx
grep -rn "SearchableSelect" "$WT/src" || echo "sem referências restantes"
```

O `grep` precisa sair sem nenhuma linha. Se sobrar alguma, é um site não migrado.

- [ ] **Step 4: Rodar a suíte inteira e o typecheck**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run && npx tsc -b --noEmit
```

- [ ] **Step 5: Commitar**

```bash
git -C "$WT" add -A src/
git -C "$WT" commit -m "refactor(ui): os 6 SearchableSelect viram Combobox

Uma constante de tamanho de pagina para todo picker, no lugar do
ISSUE_PICKER_LIMIT local de Vouchers."
```

---

### Task 5: Os três selects que nunca tiveram busca

O item da spec que o operador sente primeiro: os três lugares que carregam da API e
truncam calados.

**Files:**
- Modify: `src/pages/Vouchers.tsx:173-177` e `:428-438`
- Modify: `src/pages/Beneficiaries.tsx:77-80` e `:478-509`
- Modify: `src/pages/Users.tsx:214-226`

**Interfaces:**
- Consumes: `Combobox`, `PICKER_PAGE_SIZE`, `AdvancedField` unificado.
- Produces: nenhum símbolo novo. `establishmentsQuery` some de `Vouchers.tsx`;
  `benefitsQuery` some de `Beneficiaries.tsx`.

- [ ] **Step 1: `Vouchers` — filtro de estabelecimento**

Apagar `establishmentsQuery` (linhas 173-177) por inteiro: ele existia só para alimentar
este filtro, e trazia 200 registros truncados. Trocar o campo (linhas 429-438) por:

```tsx
          {
            type: 'select',
            name: 'establishment',
            label: 'Estabelecimento',
            searchPlaceholder: 'Buscar estabelecimento...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((e) => ({ value: e.id, label: e.name })) }
            },
            fetchById: async (id: string) => {
              const establishment = await getEstablishment(id)
              return { value: establishment.id, label: establishment.name }
            },
          },
```

Acrescentar `getEstablishment` ao import de `../features/establishments/api/establishments-api`
se ainda não estiver lá.

- [ ] **Step 2: `Beneficiaries` — benefício no modal de emissão**

Apagar `benefitsQuery` (linhas 77-80). Trocar o bloco `benefitsQuery.isLoading ? … : <select>…</select>`
(linhas 478-509) por:

```tsx
                <Combobox<Benefit>
                  size="md"
                  namespace="issue-benefit"
                  value={selectedBenefitId || null}
                  onChange={(value) => setSelectedBenefitId(value ?? '')}
                  fetchOptions={async (search) => {
                    const res = await listBenefits({
                      search: search || undefined,
                      limit: PICKER_PAGE_SIZE,
                    })
                    // `isIssuable` é regra de cliente e some da contagem do
                    // servidor, então o total precisa ser o da lista filtrada,
                    // senão o rodapé promete registros que não existem aqui.
                    const items = res.items.filter(isIssuable)
                    return { ...res, items, total: items.length }
                  }}
                  fetchById={getBenefit}
                  getId={(benefit) => benefit.id}
                  getLabel={(benefit) => {
                    const priceStr = ((benefit.valueTierCents ?? 0) / 100).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })
                    return (
                      benefit.displayLabel ||
                      (benefit.establishment?.name
                        ? `${benefit.name} [${benefit.establishment.name}]`
                        : `${benefit.name} - ${priceStr}`)
                    )
                  }}
                  placeholder="Buscar benefício..."
                  emptyMessage="Nenhum benefício encontrado."
                />
```

Acrescentar aos imports: `getBenefit` de `../features/benefits/api/benefits-api`, `Benefit`
de `../features/benefits/types/benefit.types`, `Combobox` e `PICKER_PAGE_SIZE`.

- [ ] **Step 3: `Users` — filtro de perfil**

Perfis são três, semeados (ver "Escopo" no plano do backend), então é vocabulário fechado
e **não** ganha busca. Só passa pelo componente. O campo (linhas 216-224) fica:

```tsx
          {
            type: 'select',
            name: 'role',
            label: 'Perfil',
            options: (rolesQuery.data ?? []).map((role) => ({
              value: role.id,
              label: role.label || role.name,
            })),
          },
```

Ou seja: sem mudança no objeto — o `Combobox` do Task 3 já o renderiza, e com 3 opções o
`SEARCHABLE_THRESHOLD` deixa a busca desligada sozinho. Confirme lendo o arquivo que
nenhuma outra mudança é necessária, e não invente uma.

- [ ] **Step 4: Rodar tudo**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run && npx tsc -b --noEmit
```

Esperado: PASS. `tsc` vai apontar `establishmentsQuery`/`benefitsQuery` não usados se
alguma referência sobrou — resolva removendo a referência, nunca reintroduzindo a query.

- [ ] **Step 5: Commitar**

```bash
git -C "$WT" add -A src/
git -C "$WT" commit -m "feat(filtros): busca nos tres selects que truncavam calados

Estabelecimento em Vouchers trazia 200 registros sem busca; o benefico
do modal de Beneficiaries pegava 50 do backend e ainda filtrava
isIssuable no cliente, entao mostrava menos que isso sem dizer."
```

---

### Task 6: Cidade e Segmento viram pickers

Depende do PR de backend (Task 2 do plano irmão) estar mesclado e publicado em staging.
**Confirme antes de começar:** `curl -s -H "Authorization: Bearer $TOKEN" "$API/establishments/cities" | head`
precisa devolver `{"items":[...]}` e não 404.

**Files:**
- Modify: `src/features/establishments/api/establishments-api.ts`
- Modify: `src/features/establishments/api/establishments-api.test.ts`
- Modify: `src/pages/Partners.tsx:252-256`

**Interfaces:**
- Produces:
  - `listEstablishmentCities(params?: { search?: string; limit?: number }): Promise<PageResult<string>>`
  - `listEstablishmentSegments(params?: { search?: string; limit?: number }): Promise<PageResult<string>>`

- [ ] **Step 1: Escrever o teste de mapeamento de rota**

Em `src/features/establishments/api/establishments-api.test.ts`, no padrão que o arquivo
já usa (`vi.mock` do `apiRequest`, asserção sobre a URL montada):

```ts
it('mapeia as rotas de valores distintos', () => {
  void listEstablishmentCities({ search: 'sao', limit: 20 })
  void listEstablishmentSegments()

  expect(apiRequest).toHaveBeenNthCalledWith(1, '/establishments/cities?search=sao&limit=20')
  expect(apiRequest).toHaveBeenNthCalledWith(2, '/establishments/segments')
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/features/establishments
```

- [ ] **Step 3: Implementar as duas funções**

Acrescentar ao fim de `establishments-api.ts`, seguindo a forma das que já existem:

```ts
export interface ListFacetParams {
  search?: string
  limit?: number
  offset?: number
}

async function listFacet(path: string, params: ListFacetParams): Promise<PageResult<string>> {
  const searchParams = new URLSearchParams()
  if (params.search) searchParams.set('search', params.search)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const queryStr = searchParams.toString()
  const response = await apiRequest<PageResult<string> | string[]>(
    `${path}${queryStr ? `?${queryStr}` : ''}`,
  )

  // A mesma tolerância das outras listas deste arquivo: página OU array cru.
  if (Array.isArray(response)) {
    return { items: response, total: response.length, limit: params.limit ?? 0, offset: 0 }
  }
  return response ?? { items: [], total: 0, limit: params.limit ?? 0, offset: 0 }
}

export function listEstablishmentCities(params: ListFacetParams = {}): Promise<PageResult<string>> {
  return listFacet('/establishments/cities', params)
}

export function listEstablishmentSegments(
  params: ListFacetParams = {},
): Promise<PageResult<string>> {
  return listFacet('/establishments/segments', params)
}
```

- [ ] **Step 4: Trocar os dois campos de `Partners`**

Substituir as linhas 253-254 por:

```tsx
          {
            type: 'select',
            name: 'city',
            label: 'Cidade',
            searchPlaceholder: 'Buscar cidade...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishmentCities({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((c) => ({ value: c, label: c })) }
            },
            // O valor É o rótulo, então resolver não precisa de ida ao servidor.
            fetchById: async (value: string) => ({ value, label: value }),
          },
          {
            type: 'select',
            name: 'segment',
            label: 'Segmento',
            searchPlaceholder: 'Buscar segmento...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishmentSegments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((s) => ({ value: s, label: s })) }
            },
            fetchById: async (value: string) => ({ value, label: value }),
          },
```

- [ ] **Step 5: Rodar e commitar**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run && npx tsc -b --noEmit
git -C "$WT" add -A src/
git -C "$WT" commit -m "feat(parceiros): Cidade e Segmento viram picker

Eram texto livre casado por igualdade exata no backend, entao 'sao
paulo' nao achava 'Sao Paulo' e a tela nao dizia por que. Escolher de
uma lista faz a igualdade exata virar o comportamento certo."
```

---

### Task 7: Os dois selects estáticos restantes

**Files:**
- Modify: `src/pages/Beneficiaries.tsx:696-720`
- Modify: `src/components/common/PaginationControl.tsx:33-48`

- [ ] **Step 1: `Beneficiaries` — classificação no formulário**

Trocar o `<select>` (linhas 698-717) por:

```tsx
                      <Combobox
                        size="md"
                        clearable={false}
                        value={form.companyProfile?.classification ?? 'UNKNOWN'}
                        onChange={(value) =>
                          setForm({
                            ...form,
                            companyProfile: {
                              ...form.companyProfile,
                              classification:
                                (value as (typeof COMPANY_CLASSIFICATIONS)[number]) ?? 'UNKNOWN',
                            },
                          })
                        }
                        options={COMPANY_CLASSIFICATIONS.map((c) => ({
                          value: c,
                          label: COMPANY_CLASSIFICATION_LABELS[c],
                        }))}
                      />
```

`clearable={false}`: o campo sempre tem valor, e `UNKNOWN` já é o "não informado".

- [ ] **Step 2: `PaginationControl` — itens por página**

Trocar o `<select>` (linhas 36-46) por:

```tsx
            <div className="w-24">
              <Combobox
                size="sm"
                clearable={false}
                value={String(limit)}
                onChange={(value) => value && onLimitChange(Number(value))}
                options={pageSizeOptions.map((option) => ({
                  value: String(option),
                  label: String(option),
                }))}
              />
            </div>
```

- [ ] **Step 3: Rodar tudo**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run && npx tsc -b --noEmit
```

`DataTable.test.tsx` interage com o rodapé — se algum caso consultava `getByRole('combobox')`
ou um `<select>`, atualize a consulta ao que o `Combobox` emite.

- [ ] **Step 4: Commitar**

```bash
git -C "$WT" add -A src/
git -C "$WT" commit -m "refactor(ui): os dois selects estaticos restantes viram Combobox"
```

---

### Task 8: Apagar os mapas de 200 (correlato 1)

`Users.tsx:56` e `Benefits.tsx:74` disparam `listEstablishments({ limit: 200 })` só para
montar um `id→nome` e nomear a coluna "Parceiro". O backend **já devolve** o
estabelecimento embutido em cada linha — `establishment: EstablishmentSummaryDto` em
`access/dto/user-response.dto.ts:54` e `catalog/dto/benefit-response.dto.ts:29` — e os
tipos do front já declaram isso (`User.establishment`, `Benefit.establishment`). É deleção,
não paginação: acima de 200 parceiros a coluna hoje fica vazia para os excedentes.

**Files:**
- Modify: `src/pages/Users.tsx:50-58`, `:68-76`, `:125`, `:164`
- Modify: `src/pages/Benefits.tsx:74-88`, `:269`, `:344`

- [ ] **Step 1: `Users.tsx`**

Apagar `establishmentsQuery` (linhas 50-62, incluindo o comentário sobre a permissão, que
deixa de fazer sentido) e `establishmentNameById` (68-76). Na coluna (linha 125), trocar
`(establishmentNameById[row.original.establishmentId] ?? 'Não informado')` por
`(row.original.establishment?.name ?? 'Não informado')`. Remover `establishmentNameById` do
array de dependências do `useMemo` (linha 164). Remover o import de `listEstablishments` se
ficar sem uso — `getEstablishment` continua em uso pelo filtro de parceiro.

- [ ] **Step 2: `Benefits.tsx`**

Apagar `establishmentsQuery` (74-79) e `establishmentNameById` (80-88). Na coluna (269),
trocar pela leitura direta de `row.original.establishment?.name`, preservando o fallback que
já está no arquivo. Remover do array de dependências (344).

- [ ] **Step 3: Confirmar que não sobrou referência**

```bash
grep -rn "establishmentNameById" "$WT/src" || echo "sem referências restantes"
```

- [ ] **Step 4: Rodar e commitar**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run && npx tsc -b --noEmit
git -C "$WT" add -A src/
git -C "$WT" commit -m "fix(listas): le o parceiro da propria linha, nao de um mapa de 200

A API ja devolve establishment embutido em cada usuario e cada
beneficio. O mapa era uma segunda requisicao por pagina que ainda
deixava a coluna vazia acima de 200 parceiros."
```

---

### Task 9: Paginar os extratos de `PartnerDetails` (correlato 2)

`listStatements` devolve array cru (`statements-api.ts:22`) e `PartnerDetails.tsx:132` chama
sem `limit`, pegando 50 do backend e descartando o `total`. O backend já tem
`STATEMENT_LIST_SPEC` com `limit`/`offset` e desempate por `id`.

**Files:**
- Modify: `src/features/statements/api/statements-api.ts:10-24`
- Modify: `src/features/statements/api/statements-api.test.ts`
- Modify: `src/pages/PartnerDetails.tsx:132-136`, `:259-277`

**Interfaces:**
- Produces: `listStatements(params?): Promise<PageResult<StatementListItem>>` — **muda a
  forma de retorno**, de `StatementListItem[]` para o envelope. Todo consumidor precisa ser
  ajustado; `grep -rn "listStatements" src/` para achá-los.

- [ ] **Step 1: Atualizar o teste da API**

Em `statements-api.test.ts`, o caso que assere array precisa passar a asserir o envelope:

```ts
it('devolve o envelope, tolerando array cru', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [], total: 7, limit: 20, offset: 0 })
  await expect(listStatements({ establishment: 'e1' })).resolves.toEqual({
    items: [], total: 7, limit: 20, offset: 0,
  })

  vi.mocked(apiRequest).mockResolvedValueOnce([])
  await expect(listStatements()).resolves.toEqual({
    items: [], total: 0, limit: 0, offset: 0,
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run src/features/statements
```

- [ ] **Step 3: Trocar o retorno da API**

```ts
export async function listStatements(
  params: ListStatementsParams = {},
): Promise<PageResult<StatementListItem>> {
  const searchParams = new URLSearchParams()
  if (params.establishment) searchParams.set('establishment', params.establishment)
  if (params.period) searchParams.set('period', params.period)
  if (params.status) searchParams.set('status', params.status)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))

  const query = searchParams.toString()
  const response = await apiRequest<StatementListItem[] | PageResult<StatementListItem>>(
    `/statements${query ? `?${query}` : ''}`,
  )

  if (Array.isArray(response)) {
    return { items: response, total: response.length, limit: params.limit ?? 0, offset: 0 }
  }
  return response ?? { items: [], total: 0, limit: params.limit ?? 0, offset: 0 }
}
```

Acrescentar o import de `PageResult` de `../../../types/pagination.types`.

- [ ] **Step 4: Paginar a aba**

Em `PartnerDetails.tsx`, montar um `useListState` para os extratos e passar `limit`/`offset`
à query, no padrão que as 5 listas já usam:

```tsx
  const statementsList = useListState({ filters: [], defaultSort: '-period' })

  const statementsQuery = useQuery({
    queryKey: queryKeys.statements.list({
      establishment: partnerId,
      ...statementsList.queryParams,
    }),
    queryFn: () =>
      listStatements({
        establishment: partnerId,
        limit: statementsList.limit,
        offset: statementsList.queryParams.offset as number,
      }),
    enabled: Boolean(partnerId),
  })
```

O `useMemo` da linha 259 lê `statementsQuery.data` como array — passa a ler
`statementsQuery.data?.items ?? []`. Abaixo da tabela de extratos, acrescentar:

```tsx
      <PaginationControl
        total={statementsQuery.data?.total ?? 0}
        page={statementsList.page}
        limit={statementsList.limit}
        onPageChange={statementsList.setPage}
        onLimitChange={statementsList.setLimit}
      />
```

Leia `src/hooks/use-list-state.ts` antes de escrever isto: os nomes exatos de `page`,
`setPage`, `limit`, `setLimit` e `queryParams` saem de lá, e o arquivo é a fonte, não este
plano.

- [ ] **Step 5: Rodar e commitar**

```bash
cd "$WT" && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx vitest run && npx tsc -b --noEmit
git -C "$WT" add -A src/
git -C "$WT" commit -m "fix(extratos): pagina de verdade em vez de truncar em 50 calado

listStatements descartava o total que o backend ja mandava."
```

---

### Task 10: Verificação no navegador e PR

Os testes rodam em jsdom, que **não calcula layout**. Os dois riscos que a spec registra —
o menu em portal dentro dos modais `fixed inset-0 z-50`, e as variantes `data-*` do
Tailwind 4, que falham em silêncio quando a classe não aplica — só aparecem no navegador.

**Files:** nenhum.

- [ ] **Step 1: Subir o app**

```bash
cd "$WT" && npm run dev
```

- [ ] **Step 2: Percorrer a lista de verificação**

Marque cada um, olhando de verdade:

- [ ] Filtros de Vouchers: o menu de Estabelecimento abre **sobre** o painel, não recortado
- [ ] Modal de emissão em Vouchers: os menus de Beneficiário e de Benefício abrem por cima
      do modal e não ficam presos atrás dele
- [ ] Modal de emissão em Beneficiários: idem para Benefício
- [ ] A opção sob o cursor fica destacada ao navegar com as setas (é o `data-focus:`; se
      nada destacar, a variante não aplicou)
- [ ] Esc fecha o menu e devolve o foco ao campo
- [ ] Escolher preenche o campo com o rótulo
- [ ] Filtros de Parceiros: Cidade lista valores reais e achar `São Paulo` digitando
      `sao paulo` funciona
- [ ] Rodapé da tabela: o seletor de itens por página abre para cima quando a tabela está
      no fim da rolagem
- [ ] Tema escuro, se o app tiver: o menu não sai branco sobre branco

- [ ] **Step 3: Gate completo**

```bash
cd "$WT" && npm run lint \
  && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npx tsc -b --noEmit \
  && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npm run test \
  && VITE_API_URL=https://api.invalid VITE_API_TIMEOUT_MS=5000 npm run build
```

- [ ] **Step 4: Abrir a PR com base `develop`**

```bash
git -C "$WT" push -u origin feat/combobox-search
gh pr create --repo pagana-platform/pagana-voucher-web --base develop \
  --head feat/combobox-search \
  --title "feat: typeahead em todo select que carrega da API" \
  --body "$(cat <<'BODY'
## Por quê

O `SearchableSelect` do PR #55 não é um select: tem três aparências sucessivas — input
solto com painel de 200px sempre aberto, parágrafo "Carregando...", caixa com "Trocar" — e
o layout salta a cada troca. Dentro do grid de filtros, o painel sempre aberto desalinha as
células vizinhas.

## O que muda

Os 17 selects do sistema passam por um `Combobox` único sobre `@headlessui/react`. Onze
carregam da API e buscam no servidor; seis são vocabulário fechado e só uniformizam o
visual. Altura fixa em todo estado.

Três nunca tiveram busca e truncavam calados: Estabelecimento nos filtros de Vouchers
(200 registros), Benefício no modal de Beneficiários (50 do backend, ainda filtrados por
`isIssuable` no cliente) e Cidade/Segmento em Parceiros (texto livre casado por igualdade
exata — `sao paulo` não achava `São Paulo`).

Dois correlatos: os mapas de 200 em `Users`/`Benefits` eram código morto, porque a API já
manda `establishment` embutido em cada linha; e os extratos de `PartnerDetails` passam a
paginar em vez de truncar em 50.

Depende de `pagana-catalog-apps` — busca de benefício por `establishment.name` e as rotas
`/establishments/cities` e `/establishments/segments`.

## Verificação

Gate verde: `lint`, `tsc -b --noEmit`, `vitest run`, `build`. `Combobox.test.tsx` cobre
teclado, debounce, resolução do valor pré-selecionado e a garantia de que nenhuma
requisição sai com o menu fechado. Os riscos de portal-dentro-de-modal e das variantes
`data-*` do Tailwind 4 foram conferidos no navegador — jsdom não calcula layout.

Spec: `docs/superpowers/specs/2026-08-27-typeahead-combobox-design.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01Rkt8Wr77nzS7t9fZLoLKt6
BODY
)"
gh pr view --json baseRefName,url
```

`baseRefName` **precisa** ser `develop`. Se vier `main`, corrija com
`gh pr edit <n> --base develop`.
