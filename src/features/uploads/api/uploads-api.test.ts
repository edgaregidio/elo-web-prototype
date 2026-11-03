import { afterEach, describe, expect, it, vi } from 'vitest'
import { presignAvatarUpload, uploadFileToPresignedUrl } from './uploads-api'
import { apiRequest } from '../../../lib/api/api-client'
import { UploadError } from '../../../lib/api/api-error'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

class FakeXhr {
  static last: FakeXhr
  headers: Record<string, string> = {}
  method = ''
  url = ''
  status = 200
  body: unknown
  upload: { onprogress?: (e: ProgressEvent) => void } = {}
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  ontimeout?: () => void
  constructor() {
    FakeXhr.last = this
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send(body: unknown) {
    this.body = body
  }
}

const progress = (loaded: number, total: number, lengthComputable = true) =>
  ({ loaded, total, lengthComputable }) as ProgressEvent

const pdf = new File(['x'], 'nf.pdf', { type: '' })

afterEach(() => vi.unstubAllGlobals())

describe('uploadFileToPresignedUrl com onProgress (XHR)', () => {
  it('faz PUT com o Content-Type informado e reporta o percentual até 100', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const onProgress = vi.fn()
    const promise = uploadFileToPresignedUrl('https://s/u', pdf, {
      contentType: 'application/pdf',
      onProgress,
    })
    const xhr = FakeXhr.last
    expect(xhr.method).toBe('PUT')
    expect(xhr.url).toBe('https://s/u')
    expect(xhr.headers['Content-Type']).toBe('application/pdf')
    expect(xhr.body).toBe(pdf)

    xhr.upload.onprogress?.(progress(25, 100))
    xhr.upload.onprogress?.(progress(50, 100))
    xhr.upload.onprogress?.(progress(1, 0)) // total 0: ignorado
    xhr.upload.onprogress?.(progress(5, 10, false)) // não computável: ignorado
    xhr.onload?.()
    await promise

    expect(onProgress.mock.calls.map((c) => c[0])).toEqual([25, 50, 100])
  })

  it('403 vira UploadError de upload.put, sem texto técnico na mensagem do usuário', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const promise = uploadFileToPresignedUrl('https://s/u', pdf, { onProgress: vi.fn() })
    FakeXhr.last.status = 403
    FakeXhr.last.onload?.()
    const error = await promise.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UploadError)
    expect(error).toMatchObject({ op: 'upload.put', status: 403 })
    expect((error as UploadError).userMessage).not.toMatch(/403|PUT|storage/i)
  })

  it('erro de rede vira UploadError sem status', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const promise = uploadFileToPresignedUrl('https://s/u', pdf, { onProgress: vi.fn() })
    FakeXhr.last.onerror?.()
    const error = await promise.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UploadError)
    expect(error).toMatchObject({ op: 'upload.put' })
    expect((error as UploadError).status).toBeUndefined()
  })
})

describe('uploadFileToPresignedUrl sem onProgress (fetch)', () => {
  it('mantém o PUT por fetch e usa o contentType informado', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    await uploadFileToPresignedUrl('https://s/u', pdf, { contentType: 'application/pdf' })
    expect(fetchMock).toHaveBeenCalledWith('https://s/u', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body: pdf,
    })
  })
})

describe('presignAvatarUpload (PP-736)', () => {
  it('pede POST /uploads/avatar/presign sem `kind` (a API fixa USER_AVATAR)', () => {
    void presignAvatarUpload({ contentType: 'image/jpeg', sizeBytes: 1234 })
    expect(apiRequest).toHaveBeenCalledWith('/uploads/avatar/presign', {
      op: 'upload.avatarPresign',
      method: 'POST',
      body: { contentType: 'image/jpeg', sizeBytes: 1234 },
    })
  })
})
