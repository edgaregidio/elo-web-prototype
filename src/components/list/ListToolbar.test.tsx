import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { useListState } from '../../hooks/use-list-state'
import { ListToolbar, type AdvancedField } from './ListToolbar'

const FIELDS: AdvancedField[] = [
  {
    type: 'select',
    name: 'establishment',
    label: 'Estabelecimento',
    options: [{ value: 'e1', label: 'GAV Caldas' }],
  },
  {
    type: 'text',
    name: 'code',
    label: 'Código',
  },
]

function Harness({ fields = FIELDS }: { fields?: AdvancedField[] }) {
  const list = useListState({ filters: fields.map((f) => f.name) })
  return <ListToolbar list={list} searchPlaceholder="Pesquisar..." advancedFields={fields} />
}

const mount = (fields?: AdvancedField[]) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Harness fields={fields} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ListToolbar', () => {
  it('opens the panel, applies a filter and shows a removable chip', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))
    const chip = screen.getByText(/GAV Caldas/)
    expect(chip).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /remover filtro estabelecimento/i }))
    expect(screen.queryByText(/GAV Caldas/)).not.toBeInTheDocument()
  })

  it('shows the active count on the Filtros button', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))
    expect(screen.getByRole('button', { name: /filtros · 1/i })).toBeInTheDocument()
  })

  it('renders and applies a text field', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'ABC123' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))
    expect(screen.getByText(/ABC123/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /filtros · 1/i })).toBeInTheDocument()
  })

  it('clears all advanced filters and closes the panel on Limpar', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))
    expect(screen.getByText(/GAV Caldas/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /filtros · 1/i }))
    fireEvent.click(screen.getByRole('button', { name: /limpar/i }))

    expect(screen.queryByText(/GAV Caldas/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^filtros$/i })).toBeInTheDocument()
    expect(screen.queryByLabelText('Estabelecimento')).not.toBeInTheDocument()
  })

  it('binds the search input and clears it via the clear button', () => {
    mount()
    const search = screen.getByPlaceholderText('Pesquisar...')
    fireEvent.change(search, { target: { value: 'voucher-123' } })
    expect(search).toHaveValue('voucher-123')

    fireEvent.click(screen.getByRole('button', { name: /limpar busca/i }))
    expect(search).toHaveValue('')
  })

  it('re-seeds the draft from the applied filter on reopen', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))

    fireEvent.click(screen.getByRole('button', { name: /filtros · 1/i }))
    expect(screen.getByLabelText('Estabelecimento')).toHaveValue('e1')
  })

  it('searches, selects and applies an async-select field, resolving the chip label', async () => {
    const fetchOptions = vi.fn().mockResolvedValue({
      items: [{ value: 'e1', label: 'GAV Caldas' }],
      total: 1,
      limit: 20,
      offset: 0,
    })
    const fetchById = vi.fn().mockResolvedValue({ value: 'e1', label: 'GAV Caldas' })

    mount([
      {
        type: 'async-select',
        name: 'establishment',
        label: 'Estabelecimento',
        fetchOptions,
        fetchById,
      },
    ])

    fireEvent.click(screen.getByRole('button', { name: /filtros/i }))
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'caldas' } })

    await screen.findByText('GAV Caldas')
    fireEvent.click(screen.getByText('GAV Caldas'))
    fireEvent.click(screen.getByRole('button', { name: /aplicar/i }))

    expect(await screen.findByText(/Estabelecimento: GAV Caldas/)).toBeInTheDocument()
  })
})
