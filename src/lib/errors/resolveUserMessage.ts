import type { ApiOperation } from './operations'
import { OPERATION_MESSAGES } from './operationMessages'
import {
  API_CODE_MESSAGES,
  CLIENT_CODE_MESSAGES,
  STATUS_MESSAGES,
  GENERIC_MESSAGE,
} from './sharedMessages'

export interface ResolveInput {
  /**
   * Opcional só para chamadas cruas de teste a `apiRequest`, que não passam
   * por uma função de `src/features/*\/api/`. Toda operação de produção real
   * passa um `op` de verdade — sem ele, a camada 2 nunca resolve e a cadeia
   * cai direto no status.
   */
  op?: ApiOperation
  status?: number
  code?: string
}

const OPERATION_TABLE: Partial<Record<ApiOperation, Record<number, string>>> = OPERATION_MESSAGES

const API_TABLE: Record<string, string> = API_CODE_MESSAGES
const CLIENT_TABLE: Record<string, string> = CLIENT_CODE_MESSAGES
const STATUS_TABLE: Record<number, string> = STATUS_MESSAGES

/**
 * A cadeia de resolução, na ordem fixa da Decisão 1:
 *
 *     code → (op, status) → status → genérico
 *
 * `code` vem primeiro porque é o único campo que o backend trata como estável
 * (`api-error.ts`: "branch on this, never on `message`"). `(op, status)` vem
 * depois porque a rota discrimina quase toda colisão que o status sozinho não
 * resolve. E o genérico fecha a cadeia: nenhum caminho pode terminar em texto
 * do backend nem em string vazia, que é o critério de aceite comum a PP-15 e
 * PP-16.
 *
 * Idêntica em comportamento à do App — os testes das duas são espelhados.
 */
export function resolveUserMessage({ op, status, code }: ResolveInput): string {
  if (code) {
    const byCode = API_TABLE[code] ?? CLIENT_TABLE[code]
    if (byCode) return byCode
  }

  if (status !== undefined) {
    const byOperation = op ? OPERATION_TABLE[op]?.[status] : undefined
    if (byOperation) return byOperation

    const byStatus = STATUS_TABLE[status]
    if (byStatus) return byStatus
  }

  return GENERIC_MESSAGE
}
