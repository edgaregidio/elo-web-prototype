import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GrantRequestForm } from './GrantRequestForm'
import { renderWithProviders, paganaUser } from '../../../test/renderWithProviders'
import { createGrantRequest } from '../api/grant-requests-api'

vi.mock('../api/grant-requests-api', () => ({
  createGrantRequest: vi.fn(() => Promise.resolve({})),
}))

const future = () => {
  const date = new Date(Date.now() + 7 * 24 * 3600 * 1000)
  return date.toISOString().slice(0, 16)
}

describe('GrantRequestForm', () => {
  it('só habilita o envio com permissão, validade futura e justificativa', async () => {
    renderWithProviders(
      <GrantRequestForm userId="u1" flags={['canReviewStatements', 'canViewAudit']} />,
      { user: paganaUser() },
    )
    const submit = screen.getByRole('button', { name: /Enviar solicitação/ })
    expect(submit).toBeDisabled()

    await userEvent.click(screen.getByRole('checkbox', { name: /Revisar extratos/ }))
    await userEvent.type(screen.getByLabelText('Justificativa do pedido'), 'Férias do time')
    await userEvent.type(screen.getByLabelText('Validade do pedido'), '2000-01-01T10:00')
    expect(submit).toBeDisabled()
    expect(screen.getByText('Escolha uma data futura.')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Validade do pedido'))
    await userEvent.type(screen.getByLabelText('Validade do pedido'), future())
    expect(submit).toBeEnabled()

    await userEvent.click(submit)
    await waitFor(() =>
      expect(createGrantRequest).toHaveBeenCalledWith('u1', {
        permissions: ['canReviewStatements'],
        expiresAt: new Date(future()).toISOString(),
        justification: 'Férias do time',
      }),
    )
  })

  it('não oferece o que o perfil atual do usuário já dá', () => {
    renderWithProviders(
      <GrantRequestForm
        userId="u1"
        flags={['canReviewStatements', 'canViewAudit']}
        profileFlags={['canViewAudit']}
      />,
      { user: paganaUser() },
    )
    expect(screen.getByRole('checkbox', { name: /Revisar extratos/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Ver trilha de auditoria/ })).toBeNull()
  })
})
