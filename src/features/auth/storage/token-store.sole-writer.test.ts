import { describe, expect, it } from 'vitest'

// Todo o código do app (sem os testes), como texto.
const sources = import.meta.glob<string>(
  ['../../../**/*.{ts,tsx}', '!../../../**/*.test.{ts,tsx}', '!../../../test/**'],
  { query: '?raw', import: 'default', eager: true },
)

// Toda gravação ou limpeza do par passa pela trava (`AuthLock.save`/`clear`):
// é isso que serializa a `generation` entre abas. `saveTokens`/`clearTokens`
// crus existem para os testes semearem o storage — no app, só o token-store.
describe('token-store: única porta de escrita do par', () => {
  it('nenhum módulo do app chama saveTokens/clearTokens crus', () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !path.endsWith('/token-store.ts'))
      .filter(([, text]) => /\b(saveTokens|clearTokens)\s*\(/.test(text))
      .map(([path]) => path)
    expect(Object.keys(sources).length).toBeGreaterThan(50)
    expect(offenders).toEqual([])
  })
})
