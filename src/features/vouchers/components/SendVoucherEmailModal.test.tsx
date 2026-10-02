import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import { SendVoucherEmailModal } from './SendVoucherEmailModal'
import type { Voucher } from '../types/voucher.types'

vi.mock('../api/vouchers-api', () => ({ sendVoucherEmail: vi.fn() }))

const base: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'ISSUED',
  valueSnapshotCents: 10000,
} as Voucher

function placeholder() {
  return document.querySelector('input[type="email"]')?.getAttribute('placeholder')
}

function destinatario() {
  return screen.getByText('Destinatário padrão').parentElement?.textContent ?? ''
}

describe('SendVoucherEmailModal — destinatário padrão', () => {
  it('sem a chave email (como vem da lista) NÃO afirma que não há e-mail', () => {
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{ ...base, beneficiary: { id: 'b-1', name: 'Fulano' } }}
        onClose={vi.fn()}
      />,
    )
    expect(destinatario()).not.toContain('Nenhum e-mail cadastrado')
    expect(destinatario()).toContain('O e-mail cadastrado, se houver')
    expect(placeholder()).toBe('Deixe em branco para usar o e-mail cadastrado')
  })

  it('com email: null afirma que não há e-mail cadastrado', () => {
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{ ...base, beneficiary: { id: 'b-1', name: 'Fulano', email: null } }}
        onClose={vi.fn()}
      />,
    )
    expect(destinatario()).toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Informe um e-mail')
  })

  it('com email vazio também afirma que não há e-mail cadastrado', () => {
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{ ...base, beneficiary: { id: 'b-1', name: 'Fulano', email: '  ' } }}
        onClose={vi.fn()}
      />,
    )
    expect(destinatario()).toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Informe um e-mail')
  })

  it('com email mostra o endereço', () => {
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{ ...base, beneficiary: { id: 'b-1', name: 'Fulano', email: 'f@example.com' } }}
        onClose={vi.fn()}
      />,
    )
    expect(destinatario()).toContain('f@example.com')
    expect(destinatario()).not.toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Deixe em branco para usar o e-mail cadastrado')
  })
})
