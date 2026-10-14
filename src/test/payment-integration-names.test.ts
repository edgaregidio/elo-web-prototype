import { describe, expect, it } from 'vitest'
import { findIntegrationNames } from './payment-integration-names'

// Todo o código de tela (sem os testes nem o apoio de teste), como texto.
const sources = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../test/**'],
  { query: '?raw', import: 'default', eager: true },
)

describe('findIntegrationNames', () => {
  it('aponta o nome da integração em texto de JSX, com arquivo e linha', () => {
    const source = [
      'export function Aviso() {',
      '  return <p>A aprovação envia o extrato para pagamento no Zeev.</p>',
      '}',
    ].join('\n')

    expect(findIntegrationNames('Aviso.tsx', source)).toEqual([
      {
        file: 'Aviso.tsx',
        line: 2,
        text: 'A aprovação envia o extrato para pagamento no Zeev.',
      },
    ])
  })

  it('aponta o nome em literal de string e em template, sem distinguir caixa', () => {
    const source = [
      "const titulo = 'Enviado ao UAU'",
      'const frase = `Pagamento confirmado pelo zeev em ${data}`',
    ].join('\n')

    expect(findIntegrationNames('x.ts', source).map((hit) => hit.line)).toEqual([1, 2])
  })

  it('não aponta comentário, identificador nem caminho de import', () => {
    const source = [
      "import { zeev } from './zeev'",
      '// O Zeev recebe o extrato aprovado; o UAU confirma o pagamento.',
      '/** Id do processo no Zeev. */',
      'const zeevProcessId = zeev.id',
      'export const Aviso = () => (',
      '  <p>',
      '    {/* O Zeev não aparece para o usuário. */}',
      '    Enviado para pagamento',
      '  </p>',
      ')',
    ].join('\n')

    expect(findIntegrationNames('x.tsx', source)).toEqual([])
  })

  it('não aponta string que não vira texto: import dinâmico, tipo, chave e valor de API', () => {
    const source = [
      "const Retorno = lazy(() => import('./zeev/Retorno'))",
      "type Provedor = 'zeev' | 'uau'",
      "const id = processo['zeev']",
      "if (status === 'sent_to_zeev') notify()",
    ].join('\n')

    expect(findIntegrationNames('x.tsx', source)).toEqual([])
  })

  it('não confunde o nome com um pedaço de outra palavra', () => {
    expect(findIntegrationNames('x.ts', "const nome = 'Guaiaquil e Uauá'")).toEqual([])
  })
})

describe('textos de tela não citam a integração de pagamento (PP-336)', () => {
  it('nenhum texto de `src/` cita Zeev ou UAU', () => {
    const files = Object.entries(sources)
    // Guarda contra a varredura que passa por não ter lido nada.
    expect(files.length).toBeGreaterThan(100)

    const hits = files.flatMap(([path, text]) => findIntegrationNames(path, text))

    expect(hits).toEqual([])
  })
})
