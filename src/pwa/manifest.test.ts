import { describe, expect, it } from 'vitest'
import manifestRaw from '../../public/manifest.webmanifest?raw'
import indexHtml from '../../index.html?raw'

interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose: string
}

const manifest = JSON.parse(manifestRaw) as {
  name: string
  short_name: string
  start_url: string
  scope: string
  display: string
  orientation: string
  theme_color: string
  background_color: string
  lang: string
  icons: ManifestIcon[]
}

// Chaves relativas a este arquivo; o Vite resolve o glob em build/teste.
const publicFiles = Object.keys(import.meta.glob('../../public/**/*.png')).map((key) =>
  key.replace('../../public', ''),
)

describe('manifest.webmanifest (PP-683)', () => {
  it('é JSON válido com a identidade do Partner Web', () => {
    expect(manifest.name).toBe('Elo Parceiro')
    expect(manifest.short_name).toBe('Elo')
    expect(manifest.lang).toBe('pt-BR')
    expect(manifest.orientation).toBe('portrait')
  })

  it('abre em /parceiro, em modo standalone, com escopo na raiz', () => {
    expect(manifest.start_url).toBe('/parceiro')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
  })

  it('declara a cor de tema e a de fundo', () => {
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('traz 192 e 512 como "any" e 512 como "maskable"', () => {
    const find = (sizes: string, purpose: string) =>
      manifest.icons.find((icon) => icon.sizes === sizes && icon.purpose === purpose)
    expect(find('192x192', 'any')).toBeDefined()
    expect(find('512x512', 'any')).toBeDefined()
    expect(find('512x512', 'maskable')).toBeDefined()
  })

  it('só referencia ícones que existem em public/', () => {
    for (const icon of manifest.icons) {
      expect(publicFiles, icon.src).toContain(icon.src)
    }
  })
})

describe('index.html (PP-683)', () => {
  it('vincula o manifesto', () => {
    expect(indexHtml).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
  })

  it('traz theme-color igual ao do manifesto, com variante para o escuro', () => {
    expect(indexHtml).toContain(
      `content="${manifest.theme_color}" media="(prefers-color-scheme: light)"`,
    )
    expect(indexHtml).toMatch(
      /name="theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: dark\)"/i,
    )
  })

  it('traz o apple-touch-icon (que existe em public/) e o título no iOS', () => {
    expect(indexHtml).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />')
    expect(publicFiles).toContain('/apple-touch-icon.png')
    expect(indexHtml).toContain('name="apple-mobile-web-app-title"')
  })
})
