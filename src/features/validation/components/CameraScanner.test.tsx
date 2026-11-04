import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ABSENT_TICKS,
  CameraScanner,
  DETECT_INTERVAL_MS,
  FULL_FRAME_EVERY,
  MAX_READ_PX,
  SLOW_AFTER_MS,
} from './CameraScanner'
import { playScanBeep } from '../scan-sound'

const decodeFromCanvas = vi.fn()
const drawImage = vi.fn()
const scale = vi.fn()
vi.mock('../scan-sound', () => ({ playScanBeep: vi.fn() }))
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
    vi.mocked(playScanBeep).mockClear()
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
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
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
    Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
      configurable: true,
      get: () => 480,
    })
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
    })
    const { onRead } = setup()
    await flush()
    await tick(3)
    expect(detect).not.toHaveBeenCalled()
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(onRead).toHaveBeenCalledWith(QR)
  })

  describe('área de leitura e quadro espelhado', () => {
    beforeEach(() => {
      Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
        configurable: true,
        get: () => 640,
      })
      Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
        configurable: true,
        get: () => 480,
      })
      HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
        drawImage,
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        scale,
      })
      drawImage.mockReset()
      scale.mockReset()
    })

    it('BarcodeDetector lê só o recorte central (70% do lado menor), não o quadro todo', async () => {
      detect.mockResolvedValue([{ rawValue: QR }])
      const { onRead } = setup()
      await flush()
      await tick(1)
      expect(onRead).toHaveBeenCalledWith(QR)
      expect(detect.mock.calls[0][0]).toBeInstanceOf(HTMLCanvasElement)
      const side = Math.floor(480 * 0.7)
      expect(drawImage).toHaveBeenCalledWith(
        expect.anything(),
        (640 - side) / 2,
        (480 - side) / 2,
        side,
        side,
        0,
        0,
        side,
        side,
      )
    })

    it('BarcodeDetector: sem QR no recorte normal, lê o recorte espelhado', async () => {
      detect.mockResolvedValueOnce([]).mockResolvedValue([{ rawValue: QR }])
      const { onRead } = setup()
      await flush()
      await tick(1)
      expect(onRead).toHaveBeenCalledTimes(1)
      expect(onRead).toHaveBeenCalledWith(QR)
      expect(detect).toHaveBeenCalledTimes(2)
    })

    it('BarcodeDetector: depois de ler espelhado, o quadro seguinte já começa espelhado', async () => {
      detect.mockResolvedValueOnce([]).mockResolvedValue([{ rawValue: QR }])
      setup()
      await flush()
      await tick(1)
      // Quadro 1: normal (sem QR) e depois espelhado (leu).
      expect(scale).toHaveBeenCalledTimes(1)
      scale.mockClear()
      detect.mockClear()
      await tick(1)
      // Quadro 2: uma só leitura, já espelhada.
      expect(detect).toHaveBeenCalledTimes(1)
      expect(scale).toHaveBeenCalledWith(-1, 1)
    })

    it('lê o canvas com willReadFrequently e reduz o recorte grande a MAX_READ_PX', async () => {
      Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
        configurable: true,
        get: () => 1920,
      })
      Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
        configurable: true,
        get: () => 1080,
      })
      detect.mockResolvedValue([{ rawValue: QR }])
      setup()
      await flush()
      await tick(1)
      expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith('2d', {
        willReadFrequently: true,
      })
      const side = Math.floor(1080 * 0.7)
      expect(drawImage).toHaveBeenCalledWith(
        expect.anything(),
        (1920 - side) / 2,
        (1080 - side) / 2,
        side,
        side,
        0,
        0,
        MAX_READ_PX,
        MAX_READ_PX,
      )
    })

    it('a cada FULL_FRAME_EVERY tentativas sem QR no quadrado, lê a imagem inteira', async () => {
      // Nada no quadrado (normal e espelhado) nas duas primeiras tentativas e na
      // terceira; só a leitura da imagem inteira, logo depois, acha o QR.
      let calls = 0
      detect.mockImplementation(async () =>
        ++calls === FULL_FRAME_EVERY * 2 + 1 ? [{ rawValue: QR }] : [],
      )
      const { onRead } = setup()
      await flush()
      await tick(FULL_FRAME_EVERY)
      expect(onRead).toHaveBeenCalledWith(QR)
      // 3 tentativas × 2 orientações no quadrado + 1 na imagem inteira = 7 leituras.
      expect(calls).toBe(FULL_FRAME_EVERY * 2 + 1)
      expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 0, 640, 480, 0, 0, 640, 480)
    })

    it('BarcodeDetector: o recorte normal tem prioridade e não espelha à toa', async () => {
      detect.mockResolvedValue([{ rawValue: QR }])
      setup()
      await flush()
      await tick(1)
      expect(detect).toHaveBeenCalledTimes(1)
    })

    it('zxing: sem QR no recorte normal, lê o recorte espelhado', async () => {
      delete (window as unknown as Record<string, unknown>).BarcodeDetector
      decodeFromCanvas
        .mockImplementationOnce(() => {
          throw new Error('NotFoundException')
        })
        .mockReturnValue({ getText: () => QR })
      const { onRead } = setup()
      await flush()
      await tick(1)
      expect(onRead).toHaveBeenCalledWith(QR)
    })
  })

  describe('feedback visual e sonoro', () => {
    const tone = () => screen.getByRole('status').getAttribute('data-tone')

    it('começa âmbar, avisa para aproximar depois de SLOW_AFTER_MS e fica verde ao ler', async () => {
      setup()
      await flush()
      expect(tone()).toBe('amber')
      expect(screen.getByRole('status')).toHaveTextContent('Aponte o QR para dentro do quadrado')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS)
      })
      expect(screen.getByRole('status')).toHaveTextContent('Aproxime ou afaste')
      detect.mockResolvedValue([{ rawValue: QR }])
      await tick(1)
      expect(tone()).toBe('green')
      expect(screen.getByRole('status')).toHaveTextContent('QR lido')
    })

    it('apita agudo ao ler o QR', async () => {
      detect.mockResolvedValue([{ rawValue: QR }])
      setup()
      await flush()
      await tick(1)
      expect(playScanBeep).toHaveBeenCalledWith('ok')
    })

    it('status "checking" fica azul e "invalid" fica vermelho com apito grave', async () => {
      detect.mockResolvedValue([{ rawValue: QR }])
      const { rerender, onRead, onUseGun } = setup()
      await flush()
      await tick(1)
      rerender(
        <CameraScanner
          onRead={onRead}
          canConsumeByCode={false}
          onUseGun={onUseGun}
          status="checking"
        />,
      )
      expect(tone()).toBe('blue')
      expect(screen.getByRole('status')).toHaveTextContent('Conferindo voucher')
      rerender(
        <CameraScanner
          onRead={onRead}
          canConsumeByCode={false}
          onUseGun={onUseGun}
          status="invalid"
        />,
      )
      expect(tone()).toBe('red')
      expect(screen.getByRole('status')).toHaveTextContent('QR inválido')
      expect(playScanBeep).toHaveBeenCalledWith('error')
    })

    it('volta a âmbar quando o QR sai do quadro', async () => {
      detect.mockResolvedValueOnce([{ rawValue: QR }]).mockResolvedValue([])
      setup()
      await flush()
      await tick(1)
      expect(tone()).toBe('green')
      await tick(ABSENT_TICKS)
      expect(tone()).toBe('amber')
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
      video: { deviceId: { exact: 'b' }, width: { ideal: 1280 }, height: { ideal: 720 } },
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
