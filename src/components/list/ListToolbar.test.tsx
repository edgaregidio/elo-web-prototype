import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { useListState } from '../../hooks/use-list-state'
import { ListToolbar, type AdvancedField } from './ListToolbar'

const FIELDS: AdvancedField[] = [
  {
    type: 'select',
    name: 'establishment',
    label: 'Estabelecimento',
    options: [{ value: 'e1', label: 'GAV Caldas' }],
  },
]

function Harness() {
  const list = useListState({ filters: ['establishment'] })
  return <ListToolbar list={list} searchPlaceholder="Pesquisar..." advancedFields={FIELDS} />
}

const mount = () => render(<MemoryRouter><Harness /></MemoryRouter>)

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
})
