import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, ScanLine, SwitchCamera } from 'lucide-react'
import { playScanBeep } from '../scan-sound'
import { CameraPermissionDenied } from './CameraPermissionDenied'
import type { CameraFailure } from './CameraPermissionDenied'

/** Intervalo entre tentativas de detecção. */
export const DETECT_INTERVAL_MS = 100
/** Quadros seguidos sem QR para considerar que ele saiu do quadro (~1 s). */
export const ABSENT_TICKS = 10
/** Lado máximo, em pixels, do recorte que vai ao detector: o custo do zxing cresce com a área. */
export const MAX_READ_PX = 480
/** A cada tantas tentativas sem QR no quadrado, olha a imagem inteira (QR fora do quadrado). */
export const FULL_FRAME_EVERY = 3
/** Lado maior, em pixels, da imagem inteira que vai ao detector. */
export const FULL_FRAME_PX = 640
/** Resolução pedida à câmera: webcams costumam cair em 640×480, pouco para um QR pequeno. */
const IDEAL_SIZE = { width: { ideal: 1280 }, height: { ideal: 720 } }
/** Procurando há tanto tempo: sugere aproximar, afastar ou melhorar a luz. */
export const SLOW_AFTER_MS = 5000
/** Lado do quadrado de leitura, como fração da altura visível da imagem. */
export const READ_AREA = 0.7

interface DetectedBarcode {
  rawValue: string
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | HTMLCanvasElement): Promise<DetectedBarcode[]>
}
type BarcodeDetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorLike

type Detect = (video: HTMLVideoElement) => Promise<string | null>

interface Region {
  x: number
  y: number
  w: number
  h: number
}

/**
 * O que o vídeo mostra de verdade, em pixels do vídeo: ele é `object-cover`, então
 * a imagem é cortada nas bordas para preencher o elemento.
 */
function visibleRegion(video: HTMLVideoElement): Region {
  const { videoWidth: vw, videoHeight: vh, clientWidth: cw, clientHeight: ch } = video
  const scale = cw && ch ? Math.max(cw / vw, ch / vh) : 1
  const w = cw && ch ? Math.min(vw, cw / scale) : vw
  const h = cw && ch ? Math.min(vh, ch / scale) : vh
  return {
    x: Math.floor((vw - w) / 2),
    y: Math.floor((vh - h) / 2),
    w: Math.floor(w),
    h: Math.floor(h),
  }
}

/**
 * A área do quadrado de leitura, em pixels do vídeo: centrada, de lado
 * `READ_AREA` da altura visível. É a leitura de todo quadro.
 */
function squareRegion(video: HTMLVideoElement): Region {
  const visible = visibleRegion(video)
  const side = Math.max(1, Math.floor(Math.min(visible.w, visible.h) * READ_AREA))
  const { videoWidth: vw, videoHeight: vh } = video
  return { x: Math.floor((vw - side) / 2), y: Math.floor((vh - side) / 2), w: side, h: side }
}

/**
 * Desenha uma região do vídeo num canvas, reduzida a no máximo `maxPx` no lado
 * maior e opcionalmente espelhada na horizontal. Algumas webcams (driver ou
 * câmera virtual com "espelhar" ligado) entregam a imagem espelhada, e o QR
 * espelhado não é lido pelo detector.
 */
function drawRegion(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  region: (video: HTMLVideoElement) => Region,
  maxPx: number,
  mirrored: boolean,
): boolean {
  if (!video.videoWidth) return false
  // `willReadFrequently`: o detector lê os pixels a cada quadro (getImageData no zxing);
  // sem a dica o canvas fica na GPU e cada leitura vira uma cópia lenta.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  const { x, y, w, h } = region(video)
  const k = Math.min(1, maxPx / Math.max(w, h))
  const ow = Math.max(1, Math.round(w * k))
  const oh = Math.max(1, Math.round(h * k))
  // Atribuir width/height realoca o canvas mesmo com o mesmo valor: só quando muda.
  if (canvas.width !== ow) canvas.width = ow
  if (canvas.height !== oh) canvas.height = oh
  ctx.save()
  if (mirrored) {
    ctx.translate(ow, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, x, y, w, h, 0, 0, ow, oh)
  ctx.restore()
  return true
}

/**
 * `BarcodeDetector` (Chrome/Edge) ou, sem ele, `@zxing/browser` (carregado só se
 * preciso). Todo quadro lê a área do quadrado; a cada `FULL_FRAME_EVERY` tentativas
 * sem achar nada, lê também a imagem inteira, para o QR que está fora do quadrado.
 * Em cada região tenta a orientação (normal ou espelhada) que acertou por último
 * primeiro: uma webcam que entrega a imagem espelhada não paga duas leituras.
 */
async function createDetector(): Promise<Detect> {
  const area = document.createElement('canvas')
  let preferMirrored = false
  let attempts = 0
  const Native = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
  const detector = Native ? new Native({ formats: ['qr_code'] }) : null
  let read: (source: HTMLCanvasElement) => Promise<string | null>
  if (detector) {
    read = async (source) => (await detector.detect(source))[0]?.rawValue ?? null
  } else {
    const { BrowserQRCodeReader } = await import('@zxing/browser')
    const reader = new BrowserQRCodeReader()
    read = async (source) => {
      try {
        return reader.decodeFromCanvas(source).getText()
      } catch {
        // NotFoundException e afins: nenhum QR neste quadro.
        return null
      }
    }
  }
  return async (video) => {
    attempts += 1
    const regions: [(v: HTMLVideoElement) => Region, number][] = [[squareRegion, MAX_READ_PX]]
    if (attempts % FULL_FRAME_EVERY === 0) regions.push([visibleRegion, FULL_FRAME_PX])
    for (const [region, maxPx] of regions) {
      for (const mirrored of [preferMirrored, !preferMirrored]) {
        if (!drawRegion(area, video, region, maxPx, mirrored)) {
          return detector ? ((await detector.detect(video))[0]?.rawValue ?? null) : null
        }
        const found = await read(area)
        if (found) {
          preferMirrored = mirrored
          return found
        }
      }
    }
    return null
  }
}

function classifyFailure(error: unknown): CameraFailure {
  const name = error instanceof DOMException || error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'not-found'
  return 'other'
}

interface CameraScannerProps {
  /** Recebe a string crua do QR, uma vez por vez que ele entra no quadro. */
  onRead: (payload: string) => void
  /** QR que acabou de levar a outra etapa: só volta a valer depois de sair do quadro. */
  blockedPayload?: string | null
  canConsumeByCode: boolean
  onUseGun: () => void
  /** Do que veio depois da leitura: conferindo o voucher, ou QR que não vale. */
  status?: 'checking' | 'invalid'
}

type Phase = 'searching' | 'slow' | 'read'
type Tone = 'amber' | 'green' | 'blue' | 'red'

const TONES: Record<Tone, { corner: string; text: string }> = {
  amber: { corner: 'border-amber-400', text: 'text-amber-700 dark:text-amber-300' },
  green: { corner: 'border-green-500', text: 'text-green-700 dark:text-green-300' },
  blue: { corner: 'border-sky-400', text: 'text-sky-700 dark:text-sky-300' },
  red: { corner: 'border-red-500', text: 'text-red-700 dark:text-red-300' },
}

function feedbackFor(phase: Phase, status: CameraScannerProps['status']) {
  if (phase === 'read' && status === 'invalid')
    return { tone: 'red' as const, text: 'QR inválido, tente de novo', Icon: AlertCircle }
  if (phase === 'read' && status === 'checking')
    return { tone: 'blue' as const, text: 'Conferindo voucher…', Icon: Loader2 }
  if (phase === 'read') return { tone: 'green' as const, text: 'QR lido', Icon: CheckCircle2 }
  if (phase === 'slow')
    return {
      tone: 'amber' as const,
      text: 'Aproxime ou afaste um pouco o QR e melhore a luz',
      Icon: ScanLine,
    }
  return { tone: 'amber' as const, text: 'Aponte o QR para dentro do quadrado', Icon: ScanLine }
}

/**
 * Leitura do QR pela webcam. Liga a câmera ao montar e a libera ao desmontar
 * (quem usa só monta na etapa de leitura). Entrega o mesmo QR uma única vez
 * enquanto ele continua no quadro; o payload bloqueado também precisa sair antes.
 */
export function CameraScanner({
  onRead,
  blockedPayload = null,
  canConsumeByCode,
  onUseGun,
  status,
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onReadRef = useRef(onRead)
  const blockedRef = useRef(blockedPayload)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [failure, setFailure] = useState<CameraFailure | null>(null)
  const [phase, setPhase] = useState<Phase>('searching')

  useEffect(() => {
    if (phase !== 'searching') return
    const t = setTimeout(() => setPhase((p) => (p === 'searching' ? 'slow' : p)), SLOW_AFTER_MS)
    return () => clearTimeout(t)
  }, [phase])

  useEffect(() => {
    if (phase === 'read' && status === 'invalid') playScanBeep('error')
  }, [phase, status])

  useEffect(() => {
    onReadRef.current = onRead
  }, [onRead])

  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    let current: string | null = null
    let absent = 0
    let busy = false

    const stop = () => {
      if (timer !== null) clearInterval(timer)
      timer = null
      stream?.getTracks().forEach((t) => t.stop())
      stream = null
      if (videoRef.current) videoRef.current.srcObject = null
    }

    const handle = (payload: string | null) => {
      if (payload === null) {
        if (++absent >= ABSENT_TICKS) {
          if (current !== null) setPhase('searching')
          current = null
          blockedRef.current = null
        }
        return
      }
      absent = 0
      if (payload === blockedRef.current) return
      blockedRef.current = null
      if (payload === current) return
      current = payload
      setPhase('read')
      playScanBeep('ok')
      onReadRef.current(payload)
    }

    void (async () => {
      try {
        const video: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId }, ...IDEAL_SIZE }
          : { facingMode: { ideal: 'environment' }, ...IDEAL_SIZE }
        const acquired = await navigator.mediaDevices.getUserMedia({ video, audio: false })
        if (cancelled) {
          acquired.getTracks().forEach((t) => t.stop())
          return
        }
        stream = acquired
        // Foco contínuo, quando a câmera o oferece: QR desfocado é o que mais atrasa a leitura.
        void acquired
          .getVideoTracks()[0]
          ?.applyConstraints?.({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          })
          .catch(() => undefined)
        const detect = await createDetector()
        if (cancelled) return stop()
        const el = videoRef.current
        if (el) {
          el.srcObject = acquired
          await el.play?.().catch(() => undefined)
        }
        const devices = await navigator.mediaDevices.enumerateDevices?.()
        if (!cancelled) setCameras((devices ?? []).filter((d) => d.kind === 'videoinput'))
        if (cancelled) return stop()
        timer = setInterval(() => {
          const v = videoRef.current
          if (busy || !v) return
          busy = true
          detect(v)
            .then((p) => {
              if (!cancelled) handle(p)
            })
            .catch(() => {
              if (!cancelled) handle(null)
            })
            .finally(() => {
              busy = false
            })
        }, DETECT_INTERVAL_MS)
      } catch (error) {
        stop()
        if (!cancelled) setFailure(classifyFailure(error))
      }
    })()

    return () => {
      cancelled = true
      stop()
    }
  }, [deviceId])

  if (failure) {
    return (
      <CameraPermissionDenied
        failure={failure}
        canConsumeByCode={canConsumeByCode}
        onUseGun={onUseGun}
      />
    )
  }

  const switchCamera = () => {
    if (cameras.length < 2) return
    const active = videoRef.current?.srcObject as MediaStream | null
    const activeId = active?.getVideoTracks()[0]?.getSettings().deviceId
    const index = cameras.findIndex((c) => c.deviceId === (deviceId ?? activeId))
    setDeviceId(cameras[(index + 1) % cameras.length].deviceId)
  }

  const feedback = feedbackFor(phase, status)
  const tone = TONES[feedback.tone]
  const corner = `absolute size-8 border-4 ${tone.corner} transition-colors`

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label="Imagem da câmera"
          className="aspect-video w-full object-cover"
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div
            data-slot="read-area"
            className="absolute left-1/2 top-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            style={{ height: `${READ_AREA * 100}%` }}
          >
            <span
              className={`${corner} left-0 top-0 rounded-tl-2xl border-b-0 border-r-0 ${phase === 'slow' ? 'motion-safe:animate-pulse' : ''}`}
            />
            <span
              className={`${corner} right-0 top-0 rounded-tr-2xl border-b-0 border-l-0 ${phase === 'slow' ? 'motion-safe:animate-pulse' : ''}`}
            />
            <span
              className={`${corner} bottom-0 left-0 rounded-bl-2xl border-r-0 border-t-0 ${phase === 'slow' ? 'motion-safe:animate-pulse' : ''}`}
            />
            <span
              className={`${corner} bottom-0 right-0 rounded-br-2xl border-l-0 border-t-0 ${phase === 'slow' ? 'motion-safe:animate-pulse' : ''}`}
            />
          </div>
        </div>
      </div>
      <p
        role="status"
        data-tone={feedback.tone}
        className={`flex items-center gap-2 text-sm font-bold ${tone.text}`}
      >
        <feedback.Icon
          size={18}
          aria-hidden="true"
          className={feedback.tone === 'blue' ? 'motion-safe:animate-spin' : undefined}
        />
        {feedback.text}
      </p>
      {cameras.length > 1 && (
        <button
          type="button"
          onClick={switchCamera}
          className="self-start inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card text-text-base hover:bg-page py-3 px-6 font-semibold uppercase"
        >
          <SwitchCamera size={18} aria-hidden="true" />
          Trocar câmera
        </button>
      )}
    </div>
  )
}
