import { describe, expect, it } from 'vitest'
import { kindFromStatus } from './statusMapper'
import { AppError } from './AppError'
import { errorRegistry } from './errorRegistry'
import { getErrorMessage } from './getErrorMessage'
import { API_CODE_MESSAGES, CLIENT_CODE_MESSAGES, STATUS_MESSAGES } from './sharedMessages'

/**
 * Paridade entre `pagana-voucher-app` e `pagana-voucher-web` para o conjunto
 * de arquivos copiados verbatim (`ErrorKind.ts`, `statusMapper.ts`,
 * `AppError.ts`, `errorRegistry.ts`, `getErrorMessage.ts`) — extensão do
 * mecanismo de `sharedMessages.test.ts` (ver `design.md`, Decisão D4).
 *
 * Mesma lógica: o teste NÃO lê o arquivo do outro repositório (repos
 * separados, só um no disco em CI) — compara um resumo canônico dos VALORES
 * computados a partir do import, não do texto do arquivo. `normalizeError.ts`
 * fica fora de propósito: é o único arquivo do conjunto que é
 * especificamente diferente por repositório (importa a hierarquia de erro
 * local), então não há paridade para verificar nele.
 *
 * Mudou algo aqui? Atualize os dois repositórios no mesmo ciclo e regenere
 * `CANONICAL_DIGEST` nos dois.
 */

const CANONICAL_DIGEST = '131b1634c6fbde'

const KNOWN_STATUSES = Object.keys(STATUS_MESSAGES).map(Number)

function canonicalDigest(input: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

describe('core de erros (AppError) — paridade entre App e Web', () => {
  it('errorRegistry cobre exatamente os mesmos códigos de sharedMessages, com o mesmo texto', () => {
    const expectedCodes = Object.keys({ ...API_CODE_MESSAGES, ...CLIENT_CODE_MESSAGES }).sort()
    expect(Object.keys(errorRegistry).sort()).toEqual(expectedCodes)

    for (const [code, message] of Object.entries(API_CODE_MESSAGES)) {
      expect(errorRegistry[code].message).toBe(message)
    }
  })

  it('deve manter os textos e a classificação idênticos à versão canônica compartilhada', () => {
    const statusKinds = KNOWN_STATUSES.map((status) => [status, kindFromStatus(status)])
    const registryCodes = Object.keys(errorRegistry).sort()
    const sample = getErrorMessage(
      new AppError({
        kind: 'CONFLICT',
        message: 'fallback não deveria ser usado aqui',
        code: 'STATEMENT_ILLEGAL_TRANSITION',
      }),
    )

    const canonical = JSON.stringify({
      statusKinds,
      noStatusKind: kindFromStatus(undefined),
      registryCodes,
      sample,
    })

    expect(canonicalDigest(canonical)).toBe(CANONICAL_DIGEST)
  })
})
