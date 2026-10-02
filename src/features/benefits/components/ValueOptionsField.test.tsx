import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ValueOptionsField } from './ValueOptionsField'
import { notify } from '../../../components/@core/CustomToast'

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

describe('ValueOptionsField', () => {
  it('adiciona em ordem crescente', async () => {
    const onChange = vi.fn()
    render(<ValueOptionsField value={[10000]} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '50,00')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    expect(onChange).toHaveBeenLastCalledWith([5000, 10000])
  })

  it('recusa repetido e zero sem alterar a lista', async () => {
    vi.mocked(notify.error).mockClear()
    const onChange = vi.fn()
    render(<ValueOptionsField value={[5000]} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '50')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    await userEvent.clear(screen.getByLabelText('Novo valor (R$)'))
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(notify.error).toHaveBeenCalledTimes(2)
  })

  it('remove um valor', async () => {
    const onChange = vi.fn()
    render(<ValueOptionsField value={[5000, 10000]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /^Remover R\$.50,00$/ }))
    expect(onChange).toHaveBeenLastCalledWith([10000])
  })

  it('valor acima do teto: mensagem própria, lista intacta', async () => {
    vi.mocked(notify.error).mockClear()
    const onChange = vi.fn()
    render(<ValueOptionsField value={[]} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '100.000.000,00')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(notify.error).toHaveBeenCalledWith(
      'Valor muito alto',
      'O valor máximo é R$ 21.474.836,47.',
    )
  })
  it('valor colado com "R$" é formato inválido, não "zero" (a mensagem não engana)', async () => {
    vi.mocked(notify.error).mockClear()
    const onChange = vi.fn()
    render(<ValueOptionsField value={[]} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), 'R$ 50,00')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(notify.error).toHaveBeenCalledWith(
      'Formato inválido',
      expect.stringContaining('Digite só números'),
    )
  })

  it('o erro aparece junto ao campo (role="alert"), ligado ao input, e some ao redigitar', async () => {
    vi.mocked(notify.error).mockClear()
    render(<ValueOptionsField value={[5000]} onChange={vi.fn()} />)
    const input = screen.getByLabelText('Novo valor (R$)')
    expect(screen.queryByRole('alert')).toBeNull()

    await userEvent.type(input, '50')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    const alerta = screen.getByRole('alert')
    expect(alerta).toHaveTextContent('Esse valor já está na lista.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', alerta.id)
    expect(notify.error).toHaveBeenCalledWith('Valor repetido', 'Esse valor já está na lista.')

    await userEvent.type(input, '1')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
  })
})
