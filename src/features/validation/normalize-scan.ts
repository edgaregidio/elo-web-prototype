import type { ScanInput } from './types/validation.types'

/** Mesmo alfabeto e tamanho do código na API (`voucher/voucher-code.ts`). */
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
/** `base64url(json).base64url(assinatura)`, até 2048 caracteres. */
const QR_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const QR_MAX_LENGTH = 2048

export type NormalizedScan = { ok: true; scan: ScanInput } | { ok: false }

/**
 * Normaliza o que a pistola digitou: tira o sufixo (Enter/Tab) e espaços das
 * pontas e classifica. O QR segue íntegro (sem mexer em maiúsculas); o código
 * sobe para caixa alta. Qualquer outra coisa não é leitura.
 */
export function normalizeScan(raw: string): NormalizedScan {
  const text = raw.replace(/^[\s]+|[\s]+$/g, '')
  if (text.includes('.')) {
    if (text.length <= QR_MAX_LENGTH && QR_RE.test(text)) {
      return { ok: true, scan: { method: 'QR', qr_payload: text } }
    }
    return { ok: false }
  }
  const code = text.toUpperCase()
  if (CODE_RE.test(code)) return { ok: true, scan: { method: 'CODE', code } }
  return { ok: false }
}
