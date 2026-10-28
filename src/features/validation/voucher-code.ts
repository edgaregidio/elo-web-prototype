/** Alfabeto dos códigos de voucher (sem 0/1/I/O); espelha `voucher-code.ts` da API. */
export const VOUCHER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const VOUCHER_CODE_LENGTH = 6

const CODE_RE = new RegExp(`^[${VOUCHER_CODE_ALPHABET}]{${VOUCHER_CODE_LENGTH}}$`)

/** Código completo e dentro do alfabeto (em caixa alta). */
export function isVoucherCode(code: string): boolean {
  return CODE_RE.test(code)
}
