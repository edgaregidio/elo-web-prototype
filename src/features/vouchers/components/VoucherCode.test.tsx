import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoucherCode } from './VoucherCode'

const { success } = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success, error: vi.fn() },
}))

afterEach(() => vi.clearAllMocks())

describe('VoucherCode', () => {
  it('com código mostra o texto e copia', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(<VoucherCode code="K7M2QX" />)
    expect(screen.getByText('K7M2QX')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('K7M2QX'))
    expect(success).toHaveBeenCalled()
  })

  it('sem código mostra "—" e nenhum botão de copiar', () => {
    render(<VoucherCode />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sem código mas com "to" mantém a navegação para o voucher', () => {
    render(
      <MemoryRouter>
        <VoucherCode to="/vouchers/1" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Ver voucher' })).toHaveAttribute('href', '/vouchers/1')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('código vazio também é tratado como ausente', () => {
    render(<VoucherCode code="" />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('copyable=false esconde o botão mas mantém o código', () => {
    render(<VoucherCode code="K7M2QX" copyable={false} />)
    expect(screen.getByText('K7M2QX')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('com "to" o código é um link', () => {
    render(
      <MemoryRouter>
        <VoucherCode code="K7M2QX" to="/vouchers/1" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'K7M2QX' })).toHaveAttribute('href', '/vouchers/1')
  })
})
