import { describe, expect, it } from 'vitest'
import {
  ATTACHMENT_EMPTY_MESSAGE,
  ATTACHMENT_SIZE_MESSAGE,
  ATTACHMENT_TYPE_MESSAGE,
  STATEMENT_ATTACHMENT_MAX_BYTES,
  resolveAttachmentContentType,
  validateStatementAttachment,
} from './statement-attachment'

const file = (name: string, type: string, size = 100) =>
  new File([new Uint8Array(size)], name, { type })

describe('validateStatementAttachment', () => {
  it.each([
    ['nf.pdf', 'application/pdf'],
    ['nf.jpg', 'image/jpeg'],
    ['nf.png', 'image/png'],
    ['nf.webp', 'image/webp'],
  ])('aceita %s (%s)', (name, type) => {
    expect(validateStatementAttachment(file(name, type))).toEqual({ ok: true, contentType: type })
  })

  it('infere o tipo pela extensão quando file.type vem vazio', () => {
    expect(resolveAttachmentContentType(file('NF.JPEG', ''))).toBe('image/jpeg')
    expect(validateStatementAttachment(file('nf.PDF', ''))).toEqual({
      ok: true,
      contentType: 'application/pdf',
    })
  })

  it('infere pela extensão também quando o navegador manda application/octet-stream', () => {
    expect(validateStatementAttachment(file('NF.pdf', 'application/octet-stream'))).toEqual({
      ok: true,
      contentType: 'application/pdf',
    })
    expect(validateStatementAttachment(file('NF.exe', 'application/octet-stream'))).toEqual({
      ok: false,
      message: ATTACHMENT_TYPE_MESSAGE,
    })
  })

  it('recusa arquivo vazio', () => {
    expect(validateStatementAttachment(file('nf.pdf', 'application/pdf', 0))).toEqual({
      ok: false,
      message: ATTACHMENT_EMPTY_MESSAGE,
    })
  })

  it('recusa tipo fora da lista, mesmo com extensão aceita no nome', () => {
    expect(validateStatementAttachment(file('nf.gif', 'image/gif'))).toEqual({
      ok: false,
      message: ATTACHMENT_TYPE_MESSAGE,
    })
    expect(validateStatementAttachment(file('nf.exe', ''))).toEqual({
      ok: false,
      message: ATTACHMENT_TYPE_MESSAGE,
    })
  })

  it('aceita exatamente 10 MiB e recusa 1 byte a mais', () => {
    const limit = STATEMENT_ATTACHMENT_MAX_BYTES
    expect(validateStatementAttachment(file('a.pdf', 'application/pdf', limit)).ok).toBe(true)
    expect(validateStatementAttachment(file('a.pdf', 'application/pdf', limit + 1))).toEqual({
      ok: false,
      message: ATTACHMENT_SIZE_MESSAGE,
    })
  })
})
