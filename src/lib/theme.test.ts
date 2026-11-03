import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  applyTheme,
  readStoredPreference,
  resolveTheme,
  storePreference,
  systemPrefersDark,
} from './theme'
import { mockSystemColorScheme } from '../test/match-media'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  document.documentElement.style.colorScheme = ''
})

describe('theme (PP-749)', () => {
  it('sem valor salvo, a preferência é "system"', () => {
    expect(readStoredPreference()).toBe('system')
  })

  it.each(['light', 'dark', 'system'] as const)('lê o valor salvo %s', (value) => {
    localStorage.setItem('theme', value)
    expect(readStoredPreference()).toBe(value)
  })

  it('valor salvo estranho cai em "system"', () => {
    localStorage.setItem('theme', 'azul')
    expect(readStoredPreference()).toBe('system')
  })

  it('localStorage lançando na leitura e na escrita não quebra', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    expect(readStoredPreference()).toBe('system')
    expect(() => storePreference('dark')).not.toThrow()
  })

  it('persiste na chave "theme"', () => {
    storePreference('dark')
    expect(localStorage.getItem('theme')).toBe('dark')
  })

  it('escolha explícita vence o sistema; "system" segue o sistema', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('lê prefers-color-scheme; sem matchMedia, é claro', () => {
    mockSystemColorScheme(true)
    expect(systemPrefersDark()).toBe(true)
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined })
    expect(systemPrefersDark()).toBe(false)
  })

  it('aplica e remove a classe dark em <html>', () => {
    applyTheme('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    applyTheme('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
