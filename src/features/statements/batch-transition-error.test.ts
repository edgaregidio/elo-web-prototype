import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { describeBatchRequestRefusal } from './batch-transition-error'

function apiError(status: number, code?: string, serverMessage?: string) {
  return new ApiError({
    message: `A API respondeu com status ${status}`,
    status,
    code,
    serverMessage,
  })
}

describe('describeBatchRequestRefusal', () => {
  it('422 sem código é "informe o motivo" só quando a ação é REJECT', () => {
    const { description } = describeBatchRequestRefusal(apiError(422), 'REJECT')

    expect(description).toMatch(/motivo da rejeição/i)
  })

  it('422 sem código NÃO usa a frase de rejeição para outras ações', () => {
    for (const action of ['START_REVIEW', 'APPROVE', 'MARK_PAID'] as const) {
      const { description } = describeBatchRequestRefusal(apiError(422), action)

      expect(description).not.toMatch(/motivo da rejeição/i)
    }
  })

  it('senha ausente mantém o modal aberto independente da ação', () => {
    const { password, title } = describeBatchRequestRefusal(
      apiError(403, 'APPROVAL_PASSWORD_REQUIRED'),
      'APPROVE',
    )

    expect(password).toBe(true)
    expect(title).toBe('Confirme sua senha')
  })
})
