import { describe, expect, it } from 'vitest'
import { parseContentDispositionFilename, slugifyFilename } from './download'

describe('parseContentDispositionFilename', () => {
  it('lê filename entre aspas', () => {
    expect(
      parseContentDispositionFilename('attachment; filename="extrato-lugano-2026-08.pdf"'),
    ).toBe('extrato-lugano-2026-08.pdf')
  })

  it('lê filename sem aspas', () => {
    expect(parseContentDispositionFilename('attachment; filename=extrato.xlsx')).toBe(
      'extrato.xlsx',
    )
  })

  it('filename* em outro charset cai no filename simples', () => {
    expect(
      parseContentDispositionFilename(
        'attachment; filename="extrato-pao.pdf"; filename*=ISO-8859-1\'\'extrato-p%E3o.pdf',
      ),
    ).toBe('extrato-pao.pdf')
  })

  it('aspa escapada dentro do filename entre aspas não corta o nome', () => {
    expect(parseContentDispositionFilename('attachment; filename="extrato \\"A\\".pdf"')).toBe(
      'extrato "A".pdf',
    )
  })

  it('prefere filename* (UTF-8) ao filename simples', () => {
    expect(
      parseContentDispositionFilename(
        'attachment; filename="extrato-pao.pdf"; filename*=UTF-8\'\'extrato-p%C3%A3o.pdf',
      ),
    ).toBe('extrato-pão.pdf')
  })

  it('devolve undefined para null, vazio ou lixo', () => {
    expect(parseContentDispositionFilename(null)).toBeUndefined()
    expect(parseContentDispositionFilename('')).toBeUndefined()
    expect(parseContentDispositionFilename('inline')).toBeUndefined()
    expect(parseContentDispositionFilename('attachment; filename=""')).toBeUndefined()
    expect(parseContentDispositionFilename("attachment; filename*=UTF-8''%E0%A4%A")).toBeUndefined()
  })

  it('tira separadores de caminho do nome', () => {
    expect(parseContentDispositionFilename('attachment; filename="../../etc/passwd"')).toBe(
      '....etcpasswd',
    )
    expect(parseContentDispositionFilename('attachment; filename="..\\x.pdf"')).toBe('..x.pdf')
  })
})

describe('slugifyFilename', () => {
  it('tira acentos e troca o resto por hífen', () => {
    expect(slugifyFilename('Restaurante Lugano')).toBe('restaurante-lugano')
    expect(slugifyFilename('Pão & Cia')).toBe('pao-cia')
    expect(slugifyFilename('  --Café  da  Praça--  ')).toBe('cafe-da-praca')
  })

  it('cai em "estabelecimento" quando não sobra nada', () => {
    expect(slugifyFilename('!!!')).toBe('estabelecimento')
    expect(slugifyFilename('')).toBe('estabelecimento')
  })
})
