import { describe, expect, it } from 'vitest'
import {
  API_CODE_MESSAGES,
  CLIENT_CODE_MESSAGES,
  STATUS_MESSAGES,
  GENERIC_MESSAGE,
} from './sharedMessages'

/**
 * Paridade com `pagana-voucher-app` / `pagana-voucher-web`.
 *
 * O teste NÃO lê o arquivo do outro repositório: são repositórios separados,
 * e em CI só um dos dois está no disco. O que ele compara é um resumo canônico
 * dos DADOS — não do arquivo, porque o cabeçalho de cada cópia aponta para a
 * outra e por isso os arquivos nunca são byte a byte iguais.
 *
 * A divergência é pega em duas camadas, de propósito:
 *
 * - o inventário de chaves falha **nomeando** a chave que sobrou ou faltou,
 *   que é o erro mais comum (alguém adiciona um código de um lado só)
 * - o digest pega a edição de TEXTO, que o inventário não vê.
 *
 * Mudou algo aqui? Atualize os dois repositórios no mesmo ciclo e regenere
 * `CANONICAL_DIGEST` nos dois. O teste do outro lado falha até isso acontecer —
 * é exatamente esse o mecanismo. Ver design.md — Decisão 4.
 */

const CANONICAL_DIGEST = '5e5092885ff6d'

const EXPECTED_API_CODES = [
  'ACCOUNT_ADJUSTMENT_NOTE_INVALID',
  'ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED',
  'ACCOUNT_SPANS_OUTSIDE_SCOPE',
  'APPROVAL_PASSWORD_INVALID',
  'APPROVAL_PASSWORD_LOCKED',
  'APPROVAL_PASSWORD_REQUIRED',
  'APP_ACCESS_DISABLED',
  'BENEFICIARY_HAS_NO_EMAIL',
  'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
  'BENEFIT_NOT_PRICED',
  'BILLING_COMPANY_WITHOUT_DOCUMENT',
  'CANNOT_CONVERT_OWN_ACCOUNT',
  'CANNOT_CONVERT_SUPERADMIN',
  'CANNOT_RESET_OWN_PASSWORD',
  'CENTRAL_MOVE_REQUIRES_SUPERADMIN',
  'CODE_CONSUME_FORBIDDEN',
  'COMPANY_NOT_APPLICABLE',
  'COMPANY_REQUIRED',
  'COUPLE_NAME_IS_DERIVED',
  'COUPLE_PHONE_NOT_BRAZILIAN',
  'CURRENT_PASSWORD_INVALID',
  'EMAIL_ALREADY_VERIFIED',
  'EMAIL_CHANGE_CONFLICTING_INTENT',
  'EMAIL_CHANGE_NOT_SELF_SERVICE',
  'EMAIL_CHANGE_UNAVAILABLE',
  'EMAIL_REQUIRED',
  'EMAIL_TAKEN',
  'EMAIL_VERIFICATION_ADDRESS_CHANGED',
  'EMAIL_VERIFICATION_NO_EMAIL',
  'EMAIL_VERIFICATION_TOKEN_EXPIRED',
  'EMAIL_VERIFICATION_TOKEN_INVALID',
  'EMAIL_VERIFICATION_TOKEN_SUPERSEDED',
  'EMAIL_VERIFICATION_TOKEN_USED',
  'ESTABLISHMENT_DEACTIVATED',
  'ESTABLISHMENT_SCOPE_REQUIRED',
  'EXCEPTION_ALREADY_ADJUDICATED',
  'FORBIDDEN_ESTABLISHMENT',
  'FORBIDDEN_STRUCTURE',
  'GAV_ONLY_FLAG_ON_PARTNER',
  'GRANT_SELF_APPROVAL',
  'IDEMPOTENCY_KEY_CONFLICT',
  'ISSUER_COMPANY_REQUIRED',
  'LAST_MEMBERSHIP',
  'LOGIN_EMAIL_MISMATCH',
  'LOGIN_IMMUTABLE',
  'NOTIFICATION_PREFERENCE_LOCKED',
  'NO_ACTIVE_MEMBERSHIP',
  'PARTNER_PERMISSIONS_FIXED',
  'PASSWORD_CHANGE_REQUIRED',
  'PASSWORD_CONFIRMATION_MISMATCH',
  'PASSWORD_RESET_TOKEN_INVALID',
  'PASSWORD_UNCHANGED',
  'PERMISSION_COVERED_BY_PROFILE',
  'PERMISSION_REQUIRED_BY_GRANTED',
  'PROFILE_ARCHIVED',
  'PROFILE_IMMUTABLE',
  'PROFILE_IN_USE',
  'PROFILE_KIND_MISMATCH',
  'PROTOCOL_CODE_ALREADY_USED',
  'SALES_UNIT_REQUIRED',
  'SESSION_INACTIVE',
  'STATEMENT_ATTACHMENT_EXISTS',
  'STATEMENT_ATTACHMENT_FORBIDDEN',
  'STATEMENT_ATTACHMENT_KEY_OUT_OF_SCOPE',
  'STATEMENT_ATTACHMENT_REQUIRED',
  'STATEMENT_BILLED_TO_UNDEFINED',
  'STATEMENT_ILLEGAL_TRANSITION',
  'STRUCTURE_MISMATCH',
  'SUPERSEDED_NOT_ADJUDICATED',
  'SYNC_CONFIG_DOCUMENT_TOO_LARGE',
  'SYNC_CONFIG_DRAFT_STALE',
  'SYNC_CONFIG_NO_DRAFT',
  'SYNC_CONFIG_SCHEMA_REJECTED',
  'SYNC_CONFIG_UNFILTERED_UNCONFIRMED',
  'TARGET_NOT_OPERATOR',
  'TEMPORARY_PASSWORD_TOO_SHORT',
  'TSE_OWNED_RESOURCE_READ_ONLY',
  'TSE_WRITE_REJECTED',
  'TSE_WRITE_UNAVAILABLE',
  'USER_CONVERSION_SAME_KIND',
  'USER_VERSION_CONFLICT',
  'VALUE_TIER_NOT_POSITIVE',
  'VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED',
  'VOUCHER_NOT_RENDERABLE',
  'VOUCHER_VALUE_NOT_ALLOWED',
  'VOUCHER_VALUE_REQUIRED',
]

const EXPECTED_CLIENT_CODES = [
  'LOGIN_PASSWORD_STALE',
  'NETWORK_UNAVAILABLE',
  'PASSWORD_CHANGED_SESSION_GONE',
  'PASSWORD_CHANGE_TOKEN_EXPIRED',
  'PASSWORD_CHANGE_UNCERTAIN',
  'PASSWORD_CHANGE_UNCERTAIN_NO_SESSION',
  'PASSWORD_CHANGE_UNCONFIRMED',
  'REQUEST_TIMEOUT',
  'SESSION_ENDED',
  'SESSION_REVOKED',
  'UNREADABLE_RESPONSE',
  'UPLOAD_FAILED',
]

const EXPECTED_STATUSES = [
  '400',
  '401',
  '403',
  '404',
  '405',
  '409',
  '413',
  '422',
  '429',
  '500',
  '502',
  '503',
  '504',
]

function entries(record: Record<string, string>): Array<[string, string]> {
  return Object.keys(record)
    .sort()
    .map((key) => [key, record[key]])
}

/**
 * Digest curto e portátil (cyrb53), em JS puro.
 *
 * Não usa `crypto`: o teste espelho na Web roda sob o `tsconfig` do browser,
 * que não tem os tipos do Node. Uma função idêntica nos dois lados é o que
 * permite comparar o mesmo número — e para detectar edição acidental, um
 * digest de 53 bits basta; não há adversário aqui.
 */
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

describe('sharedMessages — paridade entre App e Web', () => {
  it('deve manter exatamente o inventário de códigos de erro da API', () => {
    expect(Object.keys(API_CODE_MESSAGES).sort()).toEqual(EXPECTED_API_CODES)
  })

  it('deve manter exatamente o inventário de códigos sintéticos do cliente', () => {
    expect(Object.keys(CLIENT_CODE_MESSAGES).sort()).toEqual(EXPECTED_CLIENT_CODES)
  })

  it('deve manter exatamente o inventário de status HTTP cobertos', () => {
    expect(Object.keys(STATUS_MESSAGES).sort()).toEqual(EXPECTED_STATUSES)
  })

  it('deve manter os textos idênticos à versão canônica compartilhada', () => {
    const canonical = JSON.stringify({
      api: entries(API_CODE_MESSAGES),
      client: entries(CLIENT_CODE_MESSAGES),
      status: entries(STATUS_MESSAGES),
      generic: GENERIC_MESSAGE,
    })

    expect(canonicalDigest(canonical)).toBe(CANONICAL_DIGEST)
  })

  it('não deve ter mensagem vazia em nenhuma camada', () => {
    const all = [
      ...Object.values(API_CODE_MESSAGES),
      ...Object.values(CLIENT_CODE_MESSAGES),
      ...Object.values(STATUS_MESSAGES),
      GENERIC_MESSAGE,
    ]

    for (const message of all) {
      expect(message.trim().length).toBeGreaterThan(0)
    }
  })
})
