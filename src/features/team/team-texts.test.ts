import { describe, expect, it } from 'vitest'

// Todo texto da equipe fala em "acesso ao aplicativo móvel" (PP-734): desligar
// não bloqueia o navegador, e "app" sozinho não diz que é só o celular.
const sources = import.meta.glob(
  ['./**/*.{ts,tsx}', '../../pages/parceiro/Equipe*.tsx', '!**/*.test.{ts,tsx}'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

describe('textos da equipe (PP-734)', () => {
  it('lê os arquivos da equipe', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(8)
  })

  it('nenhum fala em "acesso ao app"', () => {
    const offenders = Object.entries(sources)
      .filter(([, text]) =>
        /acesso ao app(?![a-zç])/i.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')),
      )
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})
