import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useListState } from '../../hooks/use-list-state'
import { renderWithProviders } from '../../test/renderWithProviders'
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
  return renderWithProviders(<Harness fields={fields} />)
}

/**
 * Escolher no combobox de Estabelecimento.
 *
 * Não é mais `fireEvent.change` sobre um `<select>`: enquanto o menu está
 * aberto a Headless UI torna o resto do documento inerte, então "Aplicar" fica
 * inalcançável até que a escolha feche a lista.
 */
async function pickEstablishment(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByLabelText('Estabelecimento'))
  await user.click(await screen.findByRole('option', { name: /GAV Caldas/ }))
}

describe('ListToolbar', () => {
  it('opens the panel, applies a filter and shows a removable chip', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await pickEstablishment(user)
    await user.click(screen.getByRole('button', { name: /aplicar/i }))
    expect(screen.getByText(/GAV Caldas/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /remover filtro estabelecimento/i }))
    expect(screen.queryByText(/GAV Caldas/)).not.toBeInTheDocument()
  })

  it('shows the active count on the Filtros button', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await pickEstablishment(user)
    await user.click(screen.getByRole('button', { name: /aplicar/i }))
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

  it('clears all advanced filters and closes the panel on Limpar', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await pickEstablishment(user)
    await user.click(screen.getByRole('button', { name: /aplicar/i }))
    expect(screen.getByText(/GAV Caldas/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /filtros · 1/i }))
    await user.click(screen.getByRole('button', { name: /^limpar$/i }))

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

  it('re-seeds the draft from the applied filter on reopen', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await pickEstablishment(user)
    await user.click(screen.getByRole('button', { name: /aplicar/i }))

    await user.click(screen.getByRole('button', { name: /filtros · 1/i }))
    // O campo mostra o RÓTULO, não mais o id cru que o `<select>` exibia.
    expect(screen.getByLabelText('Estabelecimento')).toHaveValue('GAV Caldas')
  })

  it('searches, selects and applies a server-backed select, resolving the chip label', async () => {
    const fetchOptions = vi.fn().mockResolvedValue({
      items: [{ value: 'e1', label: 'GAV Caldas' }],
      total: 1,
      limit: 20,
      offset: 0,
    })
    const fetchById = vi.fn().mockResolvedValue({ value: 'e1', label: 'GAV Caldas' })

    // Um campo com `fetchOptions` em vez de `options` é o mesmo `type: 'select'`:
    // a distinção entre vocabulário fechado e lista servida pela API é do
    // componente, não de quem declara o filtro.
    const user = userEvent.setup()
    mount([
      {
        type: 'select',
        name: 'establishment',
        label: 'Estabelecimento',
        fetchOptions,
        fetchById,
      },
    ])

    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await user.click(screen.getByLabelText('Estabelecimento'))

    await user.click(await screen.findByRole('option', { name: /GAV Caldas/ }))
    await user.click(screen.getByRole('button', { name: /aplicar/i }))

    expect(await screen.findByText(/Estabelecimento: GAV Caldas/)).toBeInTheDocument()
  })

  it('não exibe filtro sem a permissão declarada', async () => {
    const user = userEvent.setup()
    mount([
      ...FIELDS,
      { type: 'text', name: 'audit', label: 'Auditoria', requires: 'canViewAudit' },
    ])

    await user.click(screen.getByRole('button', { name: /filtros/i }))
    expect(screen.queryByLabelText('Auditoria')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Código')).toBeInTheDocument()
  })

  it('limpa o valor de um filtro escondido por permissão (ex.: vindo da URL)', async () => {
    const fields: AdvancedField[] = [
      ...FIELDS,
      { type: 'text', name: 'audit', label: 'Auditoria', requires: 'canViewAudit' },
    ]
    function Probe() {
      const list = useListState({ filters: fields.map((f) => f.name) })
      return (
        <>
          <ListToolbar list={list} searchPlaceholder="Pesquisar..." advancedFields={fields} />
          <output data-testid="filters">{JSON.stringify(list.filters)}</output>
        </>
      )
    }
    renderWithProviders(<Probe />, { route: '/?audit=x&code=abc' })

    await waitFor(() =>
      expect(screen.getByTestId('filters')).toHaveTextContent('{"code":"abc"}'),
    )
  })
})
