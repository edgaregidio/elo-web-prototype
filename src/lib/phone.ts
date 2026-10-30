/**
 * Único módulo de telefone da Web (PP-747). Porta de `src/utils/phone.ts` do
 * App: celular brasileiro com DDD, em E.164 na API (`+55DDD9XXXXXXXX`).
 */

/** Só dígitos, sem o `55` do país quando ele está claramente presente. */
export function digitsWithoutBrazilCountryCode(value: string): string {
  // Zero de operadora/tronco ("0 11 …", "055 11 …"): DDD nunca começa com 0.
  const digits = value.replace(/\D/g, '').replace(/^0+/, '')
  if (
    digits.startsWith('55') &&
    (digits.length === 13 || (value.trim().startsWith('+') && digits.length === 12))
  ) {
    return digits.slice(2)
  }
  return digits
}

/** Máscara `(DD) 9XXXX-XXXX`, aplicada enquanto se digita. */
export function formatPhoneDisplay(value: string): string {
  const digits = digitsWithoutBrazilCountryCode(value).slice(0, 11)
  if (digits.length === 0) return ''
  if (digits.length <= 2) return `(${digits}`
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

/** 11 dígitos, DDD de 11 a 99 (sem 0 no segundo dígito) e terceiro dígito 9. */
export function isValidBrazilMobileDigits(digits: string): boolean {
  if (digits.length !== 11) return false
  const ddd = Number(digits.slice(0, 2))
  return ddd >= 11 && ddd <= 99 && digits[1] !== '0' && digits[2] === '9'
}

/** `null` com o campo vazio (quem decide o que vazio significa é a tela). */
export function phoneValidationMessage(value: string): string | null {
  const digits = digitsWithoutBrazilCountryCode(value)
  if (digits.length === 0) return null
  if (!isValidBrazilMobileDigits(digits)) {
    return 'Informe um celular válido com DDD.'
  }
  return null
}

export function toE164(value: string): string | null {
  const digits = digitsWithoutBrazilCountryCode(value)
  if (digits.length === 0) return null
  return `+55${digits}`
}

export function fromE164ToDisplay(e164: string | null | undefined): string {
  if (!e164) return ''
  return formatPhoneDisplay(e164)
}
