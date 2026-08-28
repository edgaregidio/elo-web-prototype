import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Combobox, type ComboboxOption } from './Combobox'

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
