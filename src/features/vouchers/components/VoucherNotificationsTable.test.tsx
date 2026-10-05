import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { VoucherNotificationsTable } from './VoucherNotificationsTable'
import type { NotificationStatus, VoucherNotification } from '../types/voucher.types'

const base: VoucherNotification = {
  id: 'n1',
  notificationId: 'nn1',
  channel: 'EMAIL',
  template: 'voucher-issued',
  recipient: 'p@example.com',
  recipientSource: null,
  status: 'SENT',
  detail: null,
  providerRef: null,
  attemptedAt: '2026-09-01T10:00:00.000Z',
  requestedBy: null,
}

const linha = () => screen.getAllByRole('row')[1]
const celulas = () => within(linha()).getAllByRole('cell')

describe('VoucherNotificationsTable', () => {
  it('status desconhecido: rótulo cru e tom neutro (sem "undefined" na classe)', () => {
    render(
      <VoucherNotificationsTable
        items={[{ ...base, status: 'QUEUED_FUTURO' as NotificationStatus }]}
      />,
    )
    const badge = screen.getByText('QUEUED_FUTURO')
    expect(badge.className).not.toMatch(/undefined/)
    expect(badge.className).toMatch(/slate/)
  })

  it('destinatário vazio (envio automático sem registro) mostra "Não registrado"', () => {
    render(<VoucherNotificationsTable items={[{ ...base, recipient: '' }]} />)
    expect(celulas()[2].textContent).toBe('Não registrado')
  })

  it('detalhe de um envio SENT (detalhe do provedor) não é pintado como erro', () => {
    render(<VoucherNotificationsTable items={[{ ...base, detail: '250 OK queued' }]} />)
    const detalhe = screen.getByText('250 OK queued')
    expect(detalhe.className).not.toMatch(/red/)
  })

  it('detalhe de um envio FAILED é pintado como erro', () => {
    render(
      <VoucherNotificationsTable
        items={[{ ...base, status: 'FAILED', detail: 'mailbox unavailable' }]}
      />,
    )
    expect(screen.getByText('mailbox unavailable').className).toMatch(/red/)
  })

  it('cabeçalho da coluna diz "Detalhe", não "Erro" (o campo é o detalhe do provedor)', () => {
    render(<VoucherNotificationsTable items={[base]} />)
    expect(screen.getByRole('columnheader', { name: 'Detalhe' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Erro' })).toBeNull()
  })
})
