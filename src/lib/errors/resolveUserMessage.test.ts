import { describe, expect, it } from 'vitest'
import { resolveUserMessage } from './resolveUserMessage'
import { OPERATION_MESSAGES } from './operationMessages'
import { API_OPERATIONS, type ApiOperation } from './operations'
import {
  API_CODE_MESSAGES,
  CLIENT_CODE_MESSAGES,
  STATUS_MESSAGES,
  GENERIC_MESSAGE,
} from './sharedMessages'

const OPERATION_TABLE = OPERATION_MESSAGES as Record<string, Record<string, string>>

describe('camada 1 — código de erro', () => {
  it.each(Object.entries(API_CODE_MESSAGES))(
    'deve resolver %s para a mensagem catalogada',
    (code, expected) => {
      expect(resolveUserMessage({ op: 'voucher.list', status: 500, code })).toBe(expected)
    },
  )

  it.each(Object.entries(CLIENT_CODE_MESSAGES))(
    'deve resolver o código sintético %s',
    (code, expected) => {
      expect(resolveUserMessage({ op: 'voucher.list', code })).toBe(expected)
    },
  )
})

describe('camada 2 — (operação, status)', () => {
  const pairs: Array<[ApiOperation, string, string]> = []
  for (const [op, byStatus] of Object.entries(OPERATION_TABLE)) {
    for (const [status, message] of Object.entries(byStatus)) {
      pairs.push([op as ApiOperation, status, message])
    }
  }

  it.each(pairs)('deve resolver (%s, %s) para a mensagem própria', (op, status, expected) => {
    expect(resolveUserMessage({ op, status: Number(status) })).toBe(expected)
  })

  it('deve ter precedência sobre a mensagem de status', () => {
    expect(resolveUserMessage({ op: 'voucher.get', status: 404 })).not.toBe(STATUS_MESSAGES[404])
    expect(resolveUserMessage({ op: 'role.list', status: 404 })).toBe(STATUS_MESSAGES[404])
  })

  it('deve separar dois 409 de mesmo domínio pela operação', () => {
    const attach = resolveUserMessage({ op: 'statement.attach', status: 409 })
    const transition = resolveUserMessage({
      op: 'statement.transition',
      status: 409,
      code: 'STATEMENT_ILLEGAL_TRANSITION',
    })

    expect(attach).not.toBe(transition)
    expect(attach).toBe('Este extrato não aceita mais anexos na situação atual.')
    expect(transition).toBe(API_CODE_MESSAGES.STATEMENT_ILLEGAL_TRANSITION)
  })

  it('a AUSÊNCIA de código também deve discriminar, em 422 de mesma operação', () => {
    const comCodigo = resolveUserMessage({
      op: 'statement.transition',
      status: 422,
      code: 'STATEMENT_ATTACHMENT_REQUIRED',
    })
    const semCodigo = resolveUserMessage({ op: 'statement.transition', status: 422 })

    expect(comCodigo).toBe(API_CODE_MESSAGES.STATEMENT_ATTACHMENT_REQUIRED)
    expect(semCodigo).toBe('Informe o motivo para concluir esta ação.')
    expect(comCodigo).not.toBe(semCodigo)
  })
})

describe('camada 3 — status', () => {
  it.each(Object.entries(STATUS_MESSAGES))('deve resolver status %s', (status, expected) => {
    // `role.list` não tem entrada de camada 2, então cai direto na 3.
    expect(resolveUserMessage({ op: 'role.list', status: Number(status) })).toBe(expected)
  })

  it('401 de auth.login deve dizer credencial, não sessão expirada', () => {
    expect(resolveUserMessage({ op: 'auth.login', status: 401 })).toBe(
      'E-mail ou senha incorretos.',
    )
    expect(resolveUserMessage({ op: 'auth.me', status: 401 })).toBe(STATUS_MESSAGES[401])
  })
})

describe('camada 4 — fallback genérico', () => {
  it('código desconhecido não deve vazar e deve cair na cadeia seguinte', () => {
    const message = resolveUserMessage({
      op: 'statement.list',
      status: 403,
      code: 'CODIGO_QUE_NAO_EXISTE_AINDA',
    })

    expect(message).toBe('Você não tem acesso aos extratos desse estabelecimento.')
    expect(message).not.toContain('CODIGO_QUE_NAO_EXISTE_AINDA')
  })

  it('status fora do catálogo deve cair no genérico', () => {
    expect(resolveUserMessage({ op: 'voucher.list', status: 418 })).toBe(GENERIC_MESSAGE)
  })

  it('sem status e sem código deve cair no genérico', () => {
    expect(resolveUserMessage({ op: 'voucher.list' })).toBe(GENERIC_MESSAGE)
  })

  it('nunca deve devolver string vazia, para nenhuma combinação plausível', () => {
    const statuses = [0, 400, 401, 403, 404, 405, 409, 413, 418, 422, 429, 500, 502, 503, 504, 599]

    for (const op of API_OPERATIONS) {
      for (const status of statuses) {
        expect(resolveUserMessage({ op, status }).trim().length).toBeGreaterThan(0)
      }
    }
  })
})

describe('exaustividade e guarda de linguagem', () => {
  it('toda operação da camada 2 deve existir no catálogo de operações', () => {
    for (const op of Object.keys(OPERATION_TABLE)) {
      expect(API_OPERATIONS).toContain(op as ApiOperation)
    }
  })

  it('toda mensagem da camada 2 deve ser não vazia', () => {
    for (const byStatus of Object.values(OPERATION_TABLE)) {
      for (const message of Object.values(byStatus)) {
        expect(message.trim().length).toBeGreaterThan(0)
      }
    }
  })

  const allMessages = [
    ...Object.values(API_CODE_MESSAGES),
    ...Object.values(CLIENT_CODE_MESSAGES),
    ...Object.values(STATUS_MESSAGES),
    ...Object.values(OPERATION_TABLE).flatMap((byStatus) => Object.values(byStatus)),
    GENERIC_MESSAGE,
  ]

  it('nenhuma mensagem deve carregar status HTTP cru', () => {
    for (const message of allMessages) {
      expect(message).not.toMatch(/\b[45]\d{2}\b/)
    }
  })

  it('nenhuma mensagem deve carregar o nome de um código de erro', () => {
    const codeNames = [...Object.keys(API_CODE_MESSAGES), ...Object.keys(CLIENT_CODE_MESSAGES)]

    for (const message of allMessages) {
      for (const code of codeNames) {
        expect(message).not.toContain(code)
      }
    }
  })

  it('nenhuma mensagem deve carregar jargão técnico em inglês', () => {
    // Lista curta e literal de propósito: cada termo aqui apareceu de fato
    // numa mensagem que o usuário lia antes desta change.
    const forbidden = [
      'error',
      'failed',
      'failure',
      'invalid',
      'not found',
      'unauthorized',
      'forbidden',
      'timeout',
      'request',
      'response',
      'server',
      'token',
      'null',
      'undefined',
      'exception',
      'status',
    ]

    for (const message of allMessages) {
      for (const term of forbidden) {
        expect(message.toLowerCase()).not.toMatch(new RegExp(`\\b${term}\\b`))
      }
    }
  })
})
