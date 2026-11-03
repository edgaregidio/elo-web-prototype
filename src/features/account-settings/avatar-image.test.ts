import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AVATAR_MAX_BYTES,
  AVATAR_MESSAGES,
  AvatarImageError,
  isAcceptedAvatarType,
  resizeAvatar,
} from './avatar-image'

function stubCanvas(blobSize: number) {
  const drawImage = vi.fn()
  const fillRect = vi.fn()
  const toBlob = vi.fn((cb: BlobCallback) => cb(new Blob([new Uint8Array(blobSize)])))
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage, fillRect, fillStyle: '' }),
    toBlob,
  }
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement)
  return { canvas, drawImage, fillRect, toBlob }
}

function stubBitmap(width: number, height: number) {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width, height, close }))
  return close
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const png = new File(['x'], 'a.png', { type: 'image/png' })

describe('resizeAvatar (PP-736)', () => {
  it('aceita só JPG, PNG e WEBP', () => {
    expect(isAcceptedAvatarType('image/webp')).toBe(true)
    expect(isAcceptedAvatarType('image/gif')).toBe(false)
    expect(isAcceptedAvatarType('application/pdf')).toBe(false)
  })

  it('recusa o tipo antes de ler a imagem', async () => {
    const create = vi.fn()
    vi.stubGlobal('createImageBitmap', create)
    await expect(resizeAvatar(new File(['x'], 'a.gif', { type: 'image/gif' }))).rejects.toThrow(
      AVATAR_MESSAGES.invalidType,
    )
    expect(create).not.toHaveBeenCalled()
  })

  it('leva o lado maior a 512 px, em JPEG 0,82', async () => {
    const close = stubBitmap(2000, 1000)
    const { canvas, toBlob } = stubCanvas(1000)
    const out = await resizeAvatar(png)
    expect([canvas.width, canvas.height]).toEqual([512, 256])
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.82)
    expect(out.type).toBe('image/jpeg')
    expect(close).toHaveBeenCalled()
  })

  it('pinta fundo branco antes do desenho: a transparência de PNG/WEBP não sai preta no JPEG', async () => {
    stubBitmap(200, 100)
    const { fillRect, drawImage } = stubCanvas(100)
    await resizeAvatar(png)
    expect(fillRect).toHaveBeenCalledWith(0, 0, 200, 100)
    expect(fillRect.mock.invocationCallOrder[0]).toBeLessThan(drawImage.mock.invocationCallOrder[0])
  })

  it('não amplia imagem menor que 512 px', async () => {
    stubBitmap(200, 100)
    const { canvas } = stubCanvas(100)
    await resizeAvatar(png)
    expect([canvas.width, canvas.height]).toEqual([200, 100])
  })

  it('recusa o resultado acima de 2 MiB', async () => {
    stubBitmap(100, 100)
    stubCanvas(AVATAR_MAX_BYTES + 1)
    await expect(resizeAvatar(png)).rejects.toThrow(AvatarImageError)
    await expect(resizeAvatar(png)).rejects.toThrow('Arquivo maior que 2 MB não é permitido.')
  })

  it('imagem ilegível vira erro de usuário', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode')))
    await expect(resizeAvatar(png)).rejects.toThrow(AVATAR_MESSAGES.unreadable)
  })
})
