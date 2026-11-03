/**
 * Mascara chaves sensíveis (e-mail, telefone, documento) num payload de
 * auditoria antes de exibir (PP-108). Os descritores do backend já são
 * desenhados pra não carregar PII — `tests/unit/audit-payload-pii-boundary.spec.ts`
 * trava isso lá —, então isto é defesa em profundidade: se um payload
 * futuro vier a carregar um campo assim, a tela nunca mostra o valor cru.
 *
 * Casa pelo NOME da chave (contém, sem acento/caixa), não pelo formato do
 * valor: mais barato, e os nomes de campo do domínio já são previsíveis
 * (`email`, `phone`, `document`, `cpf`, `cnpj`...).
 */
const SENSITIVE_KEY_PATTERN = /e-?mail|telefone|phone|celular|document|cpf|cnpj/i

export function maskPayload(payload: Record<string, unknown>): Record<string, unknown> {
  return maskValue(payload) as Record<string, unknown>
}

function maskValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskValue)
  if (value !== null && typeof value === 'object') {
    const masked: Record<string, unknown> = {}
    for (const [key, v] of Object.entries(value)) {
      masked[key] = SENSITIVE_KEY_PATTERN.test(key) ? maskSensitive(v) : maskValue(v)
    }
    return masked
  }
  return value
}

/**
 * Sob uma chave sensível, TODO valor primitivo abaixo dela é mascarado —
 * inclusive dentro de listas (`emails: ['a@x.com']`), que não têm chave
 * própria para casar com o padrão.
 */
function maskSensitive(value: unknown): unknown {
  if (typeof value === 'string' || typeof value === 'number') return maskString(String(value))
  if (Array.isArray(value)) return value.map(maskSensitive)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskSensitive(v)]))
  }
  return value
}

function maskString(value: string): string {
  if (value.length <= 2) return '*'.repeat(value.length)
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(3, value.length - 2))}`
}
