import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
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

  it('422 STATEMENT_BILLED_TO_UNDEFINED aponta a empresa de faturamento, não o motivo da rejeição', () => {
    const { description } = describeStatementTransitionError(
      apiError(422, 'STATEMENT_BILLED_TO_UNDEFINED', 'Cannot APPROVE statement s-1'),
      'APPROVE',
    )

    expect(description).toBe(API_CODE_MESSAGES.STATEMENT_BILLED_TO_UNDEFINED)
    expect(description).not.toMatch(/motivo/i)
    expect(description).not.toContain('Cannot APPROVE')
  })

  it('422 sem código é a rejeição sem motivo', () => {
    const { description } = describeStatementTransitionError(apiError(422))

    expect(description).toMatch(/motivo/i)
  })

  it('400 sem código na rejeição é o motivo acima do limite (PP-471)', () => {
    const { description } = describeStatementTransitionError(apiError(400), 'REJECT')

    expect(description).toMatch(/motivo da rejeição/i)
    expect(description).toMatch(/no máximo 1000 caracteres/)
    expect(description).not.toMatch(/A API respondeu/)
  })

  it('400 em outra ação não fala em motivo', () => {
    const { description } = describeStatementTransitionError(apiError(400), 'MARK_PAID')

    expect(description).not.toMatch(/motivo/i)
    expect(description).toMatch(/status da fatura/i)
  })

  it('nunca repassa "A API respondeu com status N"', () => {
    const { description } = describeStatementTransitionError(apiError(500))

    expect(description).not.toMatch(/A API respondeu/)
    expect(description).toMatch(/status da fatura/i)
  })
})
