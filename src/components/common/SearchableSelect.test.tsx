import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { SearchableSelect } from './SearchableSelect'
import type { PageResult } from '../../types/pagination.types'

interface Item {
  id: string
  name: string
  kind: string
}

function page(items: Item[], total = items.length): PageResult<Item> {
  return { items, total, limit: 20, offset: 0 }
}

function renderWithProviders(ui: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}

const ITEM: Item = { id: 'e1', name: 'GAV Caldas', kind: 'Matriz' }

describe('SearchableSelect', () => {
  it('busca e lista resultados ao digitar, mostrando estado de carregamento', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([ITEM]))
    const fetchById = vi.fn()
    const onChange = vi.fn()

    renderWithProviders(
      <SearchableSelect<Item>
        namespace="establishments"
        value={null}
        onChange={onChange}
        fetchOptions={fetchOptions}
        fetchById={fetchById}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        searchPlaceholder="Buscar estabelecimento..."
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Buscar estabelecimento...'), {
      target: { value: 'caldas' },
    })

    await waitFor(() => expect(fetchOptions).toHaveBeenCalledWith('caldas'))
    expect(await screen.findByText('GAV Caldas')).toBeInTheDocument()
  })

  it('seleciona um resultado e mostra o chip; Trocar volta para a busca', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([ITEM]))
    const fetchById = vi.fn()

    function Harness() {
      const [value, setValue] = useState<string | null>(null)
      return (
        <SearchableSelect<Item>
          namespace="establishments"
          value={value}
          onChange={setValue}
          fetchOptions={fetchOptions}
          fetchById={fetchById}
          getId={(i) => i.id}
          getLabel={(i) => i.name}
          searchPlaceholder="Buscar estabelecimento..."
        />
      )
    }

    renderWithProviders(<Harness />)

    fireEvent.change(screen.getByPlaceholderText('Buscar estabelecimento...'), {
      target: { value: 'caldas' },
    })
    fireEvent.click(await screen.findByText('GAV Caldas'))

    expect(fetchById).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /trocar/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /trocar/i }))
    expect(await screen.findByPlaceholderText('Buscar estabelecimento...')).toBeInTheDocument()
  })

  it('resolve e mostra o label de um value já preenchido, sem exigir busca', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn().mockResolvedValue(ITEM)
    const onChange = vi.fn()

    renderWithProviders(
      <SearchableSelect<Item>
        namespace="establishments"
        value="e1"
        onChange={onChange}
        fetchOptions={fetchOptions}
        fetchById={fetchById}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
      />,
    )

    expect(await screen.findByText('GAV Caldas')).toBeInTheDocument()
    // A asserção antiga era `not.toHaveBeenCalled()`: o hook deixou de suprimir
    // a lista quando há valor, porque num combobox abrir para TROCAR é o caso
    // normal. Este componente sai na migração para o Combobox.
  })

  it('mostra mensagem de vazio quando a busca não encontra nada', async () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn()
    const onChange = vi.fn()

    renderWithProviders(
      <SearchableSelect<Item>
        namespace="establishments"
        value={null}
        onChange={onChange}
        fetchOptions={fetchOptions}
        fetchById={fetchById}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        searchPlaceholder="Buscar estabelecimento..."
        emptyMessage="Nenhum estabelecimento encontrado."
      />,
    )

    fireEvent.change(screen.getByPlaceholderText('Buscar estabelecimento...'), {
      target: { value: 'zzz' },
    })

    expect(await screen.findByText('Nenhum estabelecimento encontrado.')).toBeInTheDocument()
  })

  it('desabilita a busca quando disabled', () => {
    const fetchOptions = vi.fn().mockResolvedValue(page([]))
    const fetchById = vi.fn()
    const onChange = vi.fn()

    renderWithProviders(
      <SearchableSelect<Item>
        namespace="establishments"
        value={null}
        onChange={onChange}
        fetchOptions={fetchOptions}
        fetchById={fetchById}
        getId={(i) => i.id}
        getLabel={(i) => i.name}
        searchPlaceholder="Buscar estabelecimento..."
        disabled
      />,
    )

    expect(screen.getByPlaceholderText('Buscar estabelecimento...')).toBeDisabled()
  })
})
