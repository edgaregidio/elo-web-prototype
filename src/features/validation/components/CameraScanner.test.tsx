import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ABSENT_TICKS, CameraScanner, DETECT_INTERVAL_MS } from './CameraScanner'

const decodeFromCanvas = vi.fn()
vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    decodeFromCanvas = decodeFromCanvas
  },
}))

const QR = 'eyJ2IjoxfQ.c2ln'

const stop = vi.fn()
const getUserMedia = vi.fn()
const enumerateDevices = vi.fn()
const detect = vi.fn()

function makeStream() {
  return {
    getTracks: () => [{ stop }],
    getVideoTracks: () => [{ getSettings: () => ({ deviceId: 'a' }) }],
  } as unknown as MediaStream
}

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
}
async function tick(n = 1) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DETECT_INTERVAL_MS)
    })
  }
}

function setup(props: Partial<React.ComponentProps<typeof CameraScanner>> = {}) {
  const onRead = vi.fn()
  const onUseGun = vi.fn()
  const view = render(
    <CameraScanner onRead={onRead} canConsumeByCode={false} onUseGun={onUseGun} {...props} />,
  )
  return { onRead, onUseGun, ...view }
}

describe('CameraScanner', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    stop.mockReset()
    detect.mockReset()
    decodeFromCanvas.mockReset()
    getUserMedia.mockReset().mockResolvedValue(makeStream())
    enumerateDevices.mockReset().mockResolvedValue([{ kind: 'videoinput', deviceId: 'a' }])
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices },
    })
    class FakeDetector {
      detect = detect
    }
    ;(window as unknown as Record<string, unknown>).BarcodeDetector = FakeDetector
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    delete (window as unknown as Record<string, unknown>).BarcodeDetector
  })

  it('pede a câmera traseira quando houver e entrega o payload íntegro uma vez', async () => {
    detect.mockResolvedValue([{ rawValue: QR }])
    const { onRead } = setup()
    await flush()
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    })
    await tick(4)
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(onRead).toHaveBeenCalledWith(QR)
  })

  it('lê de novo só depois que o QR sai do quadro', async () => {
    detect.mockResolvedValue([{ rawValue: QR }])
    const { onRead } = setup()
    await flush()
    await tick(2)
    detect.mockResolvedValue([])
    await tick(ABSENT_TICKS)
    detect.mockResolvedValue([{ rawValue: QR }])
    await tick(2)
    expect(onRead).toHaveBeenCalledTimes(2)
  })

  it('ignora o payload bloqueado até ele sair do quadro', async () => {
    detect.mockResolvedValue([{ rawValue: QR }])
    const { onRead } = setup({ blockedPayload: QR })
    await flush()
    await tick(4)
    expect(onRead).not.toHaveBeenCalled()
    detect.mockResolvedValue([])
    await tick(ABSENT_TICKS)
    detect.mockResolvedValue([{ rawValue: QR }])
    await tick(2)
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('sem BarcodeDetector usa o fallback do zxing', async () => {
    delete (window as unknown as Record<string, unknown>).BarcodeDetector
    decodeFromCanvas.mockReturnValue({ getText: () => QR })
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
      configurable: true,
      get: () => 640,
    })
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({ drawImage: vi.fn() })
    const { onRead } = setup()
    await flush()
    await tick(3)
    expect(detect).not.toHaveBeenCalled()
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(onRead).toHaveBeenCalledWith(QR)
  })

  describe('quadro espelhado (webcam com "espelhar" ligado)', () => {
    beforeEach(() => {
      Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
        configurable: true,
        get: () => 640,
      })
      HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
        drawImage: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        scale: vi.fn(),
      })
    })

    it('BarcodeDetector: sem QR no quadro normal, lê o quadro espelhado', async () => {
      detect.mockImplementation(async (source: unknown) =>
        source instanceof HTMLCanvasElement ? [{ rawValue: QR }] : [],
      )
      const { onRead } = setup()
      await flush()
      await tick(2)
      expect(onRead).toHaveBeenCalledTimes(1)
      expect(onRead).toHaveBeenCalledWith(QR)
    })

    it('BarcodeDetector: o quadro normal tem prioridade e não espelha à toa', async () => {
      detect.mockResolvedValue([{ rawValue: QR }])
      const { onRead } = setup()
      await flush()
      await tick(2)
      expect(onRead).toHaveBeenCalledWith(QR)
      expect(detect.mock.calls.every(([source]) => source instanceof HTMLVideoElement)).toBe(true)
    })

    it('zxing: sem QR no quadro normal, lê o quadro espelhado', async () => {
      delete (window as unknown as Record<string, unknown>).BarcodeDetector
      decodeFromCanvas
        .mockImplementationOnce(() => {
          throw new Error('NotFoundException')
        })
        .mockReturnValue({ getText: () => QR })
      const { onRead } = setup()
      await flush()
      await tick(2)
      expect(onRead).toHaveBeenCalledWith(QR)
    })
  })

  it.each([
    ['NotAllowedError', 'Câmera bloqueada'],
    ['NotFoundError', 'Nenhuma câmera encontrada'],
  ])('%s mostra a tela própria com saída pela pistola', async (name, title) => {
    getUserMedia.mockRejectedValue(new DOMException('x', name))
    const { onUseGun } = setup()
    await flush()
    expect(screen.getByText(title)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Usar pistola' }))
    expect(onUseGun).toHaveBeenCalled()
  })

  it('oferece o código na tela de permissão quando há permissão', async () => {
    getUserMedia.mockRejectedValue(new DOMException('x', 'NotAllowedError'))
    setup({ canConsumeByCode: true })
    await flush()
    expect(screen.getByRole('button', { name: 'Usar pistola ou código' })).toBeInTheDocument()
  })

  it('para a stream ao desmontar', async () => {
    detect.mockResolvedValue([])
    const { unmount } = setup()
    await flush()
    unmount()
    expect(stop).toHaveBeenCalled()
  })

  it('para a stream se desmontar antes de a câmera abrir', async () => {
    const { unmount } = setup()
    unmount()
    await flush()
    expect(stop).toHaveBeenCalled()
  })

  it('mostra "Trocar câmera" só com mais de uma e abre a outra', async () => {
    detect.mockResolvedValue([])
    enumerateDevices.mockResolvedValue([
      { kind: 'videoinput', deviceId: 'a' },
      { kind: 'videoinput', deviceId: 'b' },
    ])
    setup()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: /Trocar câmera/ }))
    await flush()
    expect(getUserMedia).toHaveBeenLastCalledWith({
      video: { deviceId: { exact: 'b' } },
      audio: false,
    })
  })

  it('não mostra "Trocar câmera" com uma só', async () => {
    detect.mockResolvedValue([])
    setup()
    await flush()
    expect(screen.queryByRole('button', { name: /Trocar câmera/ })).toBeNull()
  })
})
