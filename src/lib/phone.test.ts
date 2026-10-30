import { describe, expect, it } from 'vitest'
import {
  digitsWithoutBrazilCountryCode,
  formatPhoneDisplay,
  fromE164ToDisplay,
  isValidBrazilMobileDigits,
  phoneValidationMessage,
  toE164,
} from './phone'

const INVALID = 'Informe um celular válido com DDD.'

describe('phone (PP-747)', () => {
  it('formata enquanto digita', () => {
    expect(formatPhoneDisplay('1')).toBe('(1')
    expect(formatPhoneDisplay('11')).toBe('(11')
    expect(formatPhoneDisplay('119')).toBe('(11) 9')
    expect(formatPhoneDisplay('1198765')).toBe('(11) 98765')
    expect(formatPhoneDisplay('11987654')).toBe('(11) 98765-4')
    expect(formatPhoneDisplay('11987654321')).toBe('(11) 98765-4321')
    expect(formatPhoneDisplay('119876543210000')).toBe('(11) 98765-4321')
    expect(formatPhoneDisplay('')).toBe('')
  })

  it('tira o +55 / 55 do país', () => {
    expect(digitsWithoutBrazilCountryCode('+5511987654321')).toBe('11987654321')
    expect(digitsWithoutBrazilCountryCode('5511987654321')).toBe('11987654321')
    expect(digitsWithoutBrazilCountryCode('+55 (11) 98765-4321')).toBe('11987654321')
    // Zero de operadora/tronco antes do DDD.
    expect(digitsWithoutBrazilCountryCode('0 (11) 98765-4321')).toBe('11987654321')
    expect(digitsWithoutBrazilCountryCode('055 11 98765-4321')).toBe('11987654321')
    // DDD 55 com 11 dígitos não é prefixo de país.
    expect(digitsWithoutBrazilCountryCode('55987654321')).toBe('55987654321')
  })

  it.each([['(11) 98765-4321'], ['11987654321'], ['+5511987654321'], ['(99) 99999-9999']])(
    'aceita celular válido %s',
    (value) => {
      expect(phoneValidationMessage(value)).toBeNull()
      expect(toE164(value)).toMatch(/^\+55\d{2}9\d{8}$/)
    },
  )

  it.each([
    ['fixo (11) 3456-7890', '1134567890'],
    ['fixo com 9 dígitos de celular faltando', '119876543'],
    ['DDD 0X', '01987654321'],
    ['DDD 10', '10987654321'],
    ['10 dígitos', '1198765432'],
    ['terceiro dígito não é 9', '11887654321'],
    ['12 dígitos', '119876543210'],
  ])('recusa %s', (_label, value) => {
    expect(phoneValidationMessage(value)).toBe(INVALID)
  })

  it('campo vazio não é erro de formato nem vira E.164', () => {
    expect(phoneValidationMessage('')).toBeNull()
    expect(phoneValidationMessage('   ')).toBeNull()
    expect(toE164('')).toBeNull()
  })

  it('manda E.164 e reexibe formatado', () => {
    expect(toE164('(11) 98765-4321')).toBe('+5511987654321')
    expect(fromE164ToDisplay('+5511987654321')).toBe('(11) 98765-4321')
    expect(fromE164ToDisplay(null)).toBe('')
    expect(fromE164ToDisplay(undefined)).toBe('')
  })

  it('isValidBrazilMobileDigits confere só dígitos', () => {
    expect(isValidBrazilMobileDigits('11987654321')).toBe(true)
    expect(isValidBrazilMobileDigits('1198765432')).toBe(false)
  })
})
