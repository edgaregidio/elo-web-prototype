import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { describeStatementTransitionError } from './transition-statement-error'

function apiError(status: number, code?: string, serverMessage?: string) {
  return new ApiError({
    message: `A API respondeu com status ${status}`,
    status,
    code,
    serverMessage,
  })
}

describe('describeStatementTransitionError', () => {
  it('409 STATEMENT_ILLEGAL_TRANSITION explica que o status atual não permite o movimento', () => {
    const { title, description } = describeStatementTransitionError(
      apiError(409, 'STATEMENT_ILLEGAL_TRANSITION', 'Cannot APPROVE from PENDING_ATTACHMENT'),
    )

    expect(title).toBe('Movimento não permitido')
    expect(description).toMatch(/status atual/i)
    // O backend nomeia os dois lados na message; é o único lugar que diz
    // QUAL movimento foi recusado, então vai junto.
    expect(description).toContain('Cannot APPROVE from PENDING_ATTACHMENT')
  })

  it('422 STATEMENT_ATTACHMENT_REQUIRED pede a nota fiscal', () => {
    const { description } = describeStatementTransitionError(
      apiError(422, 'STATEMENT_ATTACHMENT_REQUIRED'),
    )

    expect(description).toMatch(/nota fiscal/i)
  })

  it('422 sem código é a rejeição sem motivo', () => {
    const { description } = describeStatementTransitionError(apiError(422))

    expect(description).toMatch(/motivo/i)
  })

  it('nunca repassa "A API respondeu com status N"', () => {
    const { description } = describeStatementTransitionError(apiError(500))

    expect(description).not.toMatch(/A API respondeu/)
    expect(description).toMatch(/status da fatura/i)
  })
})
