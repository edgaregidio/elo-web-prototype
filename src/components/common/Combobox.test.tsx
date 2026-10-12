import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { Combobox, type ComboboxOption } from './Combobox'
import type { PageResult } from '../../types/pagination.types'

const OPTIONS: ComboboxOption[] = [
  { value: 'COUPLE', label: 'Casal' },
  { value: 'COMPANY', label: 'PJ' },
]

function StaticHarness({
  initial = null,
  searchable,
}: {
  initial?: string | null
  searchable?: boolean
}) {
  const [value, setValue] = useState<string | null>(initial)
  return (
    <Combobox
      value={value}
      onChange={setValue}
      options={OPTIONS}
      searchable={searchable}
      placeholder="Todos"
    />
  )
}

describe('Combobox — modo estático', () => {
  it('mostra o placeholder sem valor e o rótulo com valor', () => {
    const { unmount } = render(<StaticHarness />)
    expect(screen.getByRole('combobox')).toHaveValue('')
    expect(screen.getByRole('combobox')).toHaveAttribute('placeholder', 'Todos')
    unmount()

    render(<StaticHarness initial="COMPANY" />)
    expect(screen.getByRole('combobox')).toHaveValue('PJ')
  })

  // `immediate` abre ao focar E ja deixa a primeira opcao ativa, entao Enter
  // sozinho escolhe a primeira e ArrowDown anda para a segunda.
  it('escolhe a opção ativa com Enter', async () => {
    const user = userEvent.setup()
    render(<StaticHarness />)

    await user.click(screen.getByRole('combobox'))
    await user.keyboard('{Enter}')

    expect(screen.getByRole('combobox')).toHaveValue('Casal')
  })

  it('anda pela lista com as setas', async () => {
    const user = userEvent.setup()
    render(<StaticHarness />)

    await user.click(screen.getByRole('combobox'))
    await user.keyboard('{ArrowDown}{Enter}')

    expect(screen.getByRole('combobox')).toHaveValue('PJ')
  })

  // Duas opcoes ficam abaixo do limiar, entao a busca so existe se pedida.
  it('não deixa digitar quando a lista é curta demais para valer busca', async () => {
    const user = userEvent.setup()
    render(<StaticHarness />)

    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'pj')

    expect(screen.getByRole('combobox')).toHaveValue('')
    expect(screen.getByRole('option', { name: /Casal/ })).toBeInTheDocument()
  })

  it('filtra em memória ao digitar quando a busca está ligada', async () => {
    const user = userEvent.setup()
    render(<StaticHarness searchable />)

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
    render(<StaticHarness searchable />)

    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'zzz')

    expect(screen.getByText('Nenhum resultado encontrado.')).toBeInTheDocument()
  })
})

interface Item {
  id: string
  name: string
  kind: string
}

const ITEM: Item = { id: 'e1', name: 'GAV Caldas', kind: 'Matriz' }

const pageOf = (items: Item[], total = items.length): PageResult<Item> => ({
  items,
  total,
  limit: 20,
  offset: 0,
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
        namespace="establishments"
        value={null}
        onChange={vi.fn()}
        fetchOptions={fetchOptions}
        fetchById={vi.fn()}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    // Uma folga: se houvesse consulta na montagem, ela sairia aqui.
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(fetchOptions).not.toHaveBeenCalled()
  })

  it('busca ao abrir e refina com o termo digitado', async () => {
    const user = userEvent.setup()
    const fetchOptions = vi.fn().mockResolvedValue(pageOf([ITEM]))
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value={null}
        onChange={vi.fn()}
        fetchOptions={fetchOptions}
        fetchById={vi.fn()}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))
    await waitFor(() => expect(fetchOptions).toHaveBeenCalledWith(''))
    expect(await screen.findByRole('option', { name: /GAV Caldas/ })).toBeInTheDocument()

    await user.type(screen.getByRole('combobox'), 'caldas')
    await waitFor(() => expect(fetchOptions).toHaveBeenCalledWith('caldas'), { timeout: 3000 })
  })

  it('busca que falha diz que falhou, não "nenhum resultado"', async () => {
    const user = userEvent.setup()
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value={null}
        onChange={vi.fn()}
        fetchOptions={vi.fn().mockRejectedValue(new Error('500'))}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))

    expect(
      await screen.findByText('Não foi possível buscar as opções. Tente de novo.'),
    ).toBeVisible()
    expect(screen.queryByText('Nenhum resultado encontrado.')).not.toBeInTheDocument()
  })

  it('com todos os resultados escondidos pelo filtro, pede para refinar (não "nenhum resultado")', async () => {
    const user = userEvent.setup()
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value={null}
        onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue({ ...pageOf([ITEM]), total: 30 })}
        filterOption={() => false}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))

    expect(await screen.findByText(/já foram escolhidos\. Digite para refinar/)).toBeVisible()
  })

  it('com tudo o que existe já escolhido, diz isso (não "nenhum resultado")', async () => {
    const user = userEvent.setup()
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value={null}
        onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([ITEM]))}
        filterOption={() => false}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))

    expect(
      await screen.findByText('Todas as opções encontradas já foram escolhidas.'),
    ).toBeVisible()
  })

  it('recarga em segundo plano que falha não esconde que tudo em cache já foi escolhido', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetchOptions = vi
      .fn()
      .mockResolvedValueOnce(pageOf([ITEM]))
      .mockRejectedValue(new Error('500'))
    render(
      <QueryClientProvider client={queryClient}>
        <Combobox<Item>
          namespace="establishments"
          value={null}
          onChange={vi.fn()}
          fetchOptions={fetchOptions}
          filterOption={() => false}
          getId={(i) => i.id}
          getLabel={(i) => i.name}
        />
      </QueryClientProvider>,
    )

    await user.click(screen.getByRole('combobox'))
    expect(
      await screen.findByText('Todas as opções encontradas já foram escolhidas.'),
    ).toBeVisible()

    await queryClient.refetchQueries()
    await waitFor(() => expect(fetchOptions).toHaveBeenCalledTimes(2))

    expect(screen.getByText('Todas as opções encontradas já foram escolhidas.')).toBeVisible()
    expect(screen.queryByText(/Não foi possível buscar/)).not.toBeInTheDocument()
  })

  it('resolve o valor pré-selecionado sem o campo sumir', async () => {
    const fetchById = vi.fn().mockResolvedValue(ITEM)
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value="e1"
        onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([ITEM]))}
        fetchById={fetchById}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    // O campo existe desde o primeiro render — nunca vira um parágrafo.
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('GAV Caldas'))
    expect(fetchById).toHaveBeenCalledWith('e1')
  })

  it('mostra estado recuperável quando o id não resolve', async () => {
    const fetchById = vi.fn().mockRejectedValue(new Error('404'))
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value="sumiu-daqui"
        onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([]))}
        fetchById={fetchById}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    expect(await screen.findByText(/não encontrado/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Limpar seleção' })).toBeInTheDocument()
  })

  it('avisa quando há mais registros do que a página mostra', async () => {
    const user = userEvent.setup()
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value={null}
        onChange={vi.fn()}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([ITEM], 137))}
        fetchById={vi.fn()}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    await user.click(screen.getByRole('combobox'))
    expect(await screen.findByText(/1 de 137/)).toBeInTheDocument()
  })

  it('entrega o item inteiro em onSelectItem, além do id em onChange', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onSelectItem = vi.fn()
    renderAsync(
      <Combobox<Item>
        namespace="establishments"
        value={null}
        onChange={onChange}
        onSelectItem={onSelectItem}
        fetchOptions={vi.fn().mockResolvedValue(pageOf([ITEM]))}
        fetchById={vi.fn()}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        getHint={(i) => i.kind}
      />,
    )

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /GAV Caldas/ }))

    expect(onChange).toHaveBeenCalledWith('e1')
    expect(onSelectItem).toHaveBeenCalledWith(ITEM)
  })
})
