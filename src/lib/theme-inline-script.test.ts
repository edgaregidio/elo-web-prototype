import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import { resolveTheme, isThemePreference } from './theme'

/**
 * O script inline de `index.html` roda antes do primeiro render (PP-749, sem
 * flash). Aqui ele é extraído do arquivo e executado contra um `document`
 * falso, para provar que decide como `resolveTheme` em toda combinação.
 */
const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]

function run({
  stored,
  storageThrows = false,
  systemDark,
  hasMatchMedia = true,
}: {
  stored: string | null
  storageThrows?: boolean
  systemDark: boolean
  hasMatchMedia?: boolean
}) {
  const classes = new Set<string>()
  const style: { colorScheme?: string } = {}
  const fakeWindow = {
    matchMedia: hasMatchMedia ? () => ({ matches: systemDark }) : undefined,
  }
  const fakeStorage = {
    getItem: () => {
      if (storageThrows) throw new Error('indisponível')
      return stored
    },
  }
  const fakeDocument = {
    documentElement: { classList: { add: (name: string) => classes.add(name) }, style },
  }
  new Function('window', 'localStorage', 'document', script!)(fakeWindow, fakeStorage, fakeDocument)
  return classes.has('dark')
}

describe('script inline de index.html (PP-749)', () => {
  it('existe, antes do corpo da página', () => {
    expect(script).toBeTruthy()
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<div id="root">'))
  })

  it.each(['light', 'dark', 'system', null, 'lixo'])(
    'valor salvo %s decide igual a resolveTheme, com o sistema claro e escuro',
    (stored) => {
      for (const systemDark of [false, true]) {
        const preference = isThemePreference(stored) ? stored : 'system'
        expect(run({ stored, systemDark })).toBe(resolveTheme(preference, systemDark) === 'dark')
      }
    },
  )

  it('localStorage lançando: segue o sistema, sem quebrar', () => {
    expect(run({ stored: null, storageThrows: true, systemDark: true })).toBe(true)
    expect(run({ stored: null, storageThrows: true, systemDark: false })).toBe(false)
  })

  it('sem matchMedia e sem escolha salva: claro', () => {
    expect(run({ stored: null, systemDark: true, hasMatchMedia: false })).toBe(false)
  })
})
