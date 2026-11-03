import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import { describeBatchItemFailure, describeBatchRequestRefusal } from './batch-transition-error'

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

  it('400 na rejeição cita o limite do motivo (PP-471); nas outras ações, só a seleção', () => {
    const reject = describeBatchRequestRefusal(apiError(400), 'REJECT')
    expect(reject.description).toMatch(/no máximo 1000 caracteres/)
    expect(reject.description).not.toMatch(/A API respondeu/)
    expect(reject.password).toBe(false)

    for (const action of ['START_REVIEW', 'APPROVE', 'MARK_PAID'] as const) {
      const { description } = describeBatchRequestRefusal(apiError(400), action)

      expect(description).not.toMatch(/motivo/i)
    }
  })

  it('no pedido de um extrato só (PP-324), o 400 não manda revisar a seleção', () => {
    for (const action of ['START_REVIEW', 'APPROVE', 'REJECT', 'MARK_PAID'] as const) {
      expect(describeBatchRequestRefusal(apiError(400), action).description).toMatch(/seleção/)
      const { description } = describeBatchRequestRefusal(apiError(400), action, 'single')
      expect(description).not.toMatch(/seleção/)
      expect(description).not.toMatch(/A API respondeu/)
    }
    expect(describeBatchRequestRefusal(apiError(400), 'REJECT', 'single').description).toMatch(
      /no máximo 1000 caracteres/,
    )
  })

  it('na página do extrato (PP-104 AC7), o 400 não fala de lista nem de seleção', () => {
    for (const action of ['APPROVE', 'REJECT'] as const) {
      const { description } = describeBatchRequestRefusal(apiError(400), action, 'page')
      expect(description).not.toMatch(/lista|seleção|A API respondeu/)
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

describe('describeBatchItemFailure', () => {
  const falha500 = { statementId: 's-1', outcome: 'REFUSED' as const, status: 500 }

  it('no lote, o 500 de um item avisa que os demais não foram afetados', () => {
    expect(describeBatchItemFailure(falha500)).toMatch(/Os demais não foram afetados/)
  })

  it('no pedido de um extrato só (menu da linha, PP-324), não fala de "demais"', () => {
    expect(describeBatchItemFailure(falha500, 'single')).not.toMatch(/demais/)
  })

  it('APPROVE recusado sem CNPJ faturado (PP-371) aponta a empresa de faturamento, não o 422 genérico', () => {
    const semCnpj = {
      statementId: 's-1',
      outcome: 'REFUSED' as const,
      status: 422,
      code: 'STATEMENT_BILLED_TO_UNDEFINED',
      message: 'Cannot APPROVE statement s-1: no faturamento company resolved',
    }

    for (const scope of ['batch', 'single'] as const) {
      const text = describeBatchItemFailure(semCnpj, scope)
      expect(text).toBe(API_CODE_MESSAGES.STATEMENT_BILLED_TO_UNDEFINED)
      expect(text).not.toBe(describeBatchItemFailure({ ...semCnpj, code: undefined }, scope))
      expect(text).not.toContain('Cannot APPROVE')
    }
  })
})

describe('describeBatchItemFailure — conflito de status (PP-104 AC7)', () => {
  const illegal = {
    statementId: 'a',
    outcome: 'REFUSED' as const,
    code: 'STATEMENT_ILLEGAL_TRANSITION',
  }

  it('no lote, fala da lista que ficou velha', () => {
    expect(describeBatchItemFailure(illegal, 'batch')).toMatch(/desde que a lista foi carregada/)
  })

  it('no menu da linha de uma lista (single), continua falando da lista', () => {
    expect(describeBatchItemFailure(illegal, 'single')).toMatch(/desde que a lista foi carregada/)
  })

  it('na página do extrato, fala do extrato e da página, nunca de "lista"', () => {
    const text = describeBatchItemFailure(illegal, 'page')

    expect(text).toBe(
      'O status deste extrato mudou — outra pessoa agiu antes. A página foi atualizada; confira e tente de novo.',
    )
    expect(text).not.toMatch(/lista/)
  })
})
