import { useEffect, useRef, useState } from 'react'
import { SwitchCamera } from 'lucide-react'
import { CameraPermissionDenied } from './CameraPermissionDenied'
import type { CameraFailure } from './CameraPermissionDenied'

/** Intervalo entre tentativas de detecção. */
export const DETECT_INTERVAL_MS = 200
/** Quadros seguidos sem QR para considerar que ele saiu do quadro (~1 s). */
export const ABSENT_TICKS = 5

interface DetectedBarcode {
  rawValue: string
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>
}
type BarcodeDetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorLike

type Detect = (video: HTMLVideoElement) => Promise<string | null>

/** `BarcodeDetector` (Chrome/Edge) ou, sem ele, `@zxing/browser` (carregado só se preciso). */
async function createDetector(): Promise<Detect> {
  const Native = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
  if (Native) {
    const detector = new Native({ formats: ['qr_code'] })
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null
  }
  const { BrowserQRCodeReader } = await import('@zxing/browser')
  const reader = new BrowserQRCodeReader()
  const canvas = document.createElement('canvas')
  return async (video) => {
    if (!video.videoWidth) return null
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    try {
      return reader.decodeFromCanvas(canvas).getText()
    } catch {
      // NotFoundException e afins: nenhum QR neste quadro.
      return null
    }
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
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onReadRef = useRef(onRead)
  const blockedRef = useRef(blockedPayload)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [failure, setFailure] = useState<CameraFailure | null>(null)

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
      onReadRef.current(payload)
    }

    void (async () => {
      try {
        const video: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: { ideal: 'environment' } }
        const acquired = await navigator.mediaDevices.getUserMedia({ video, audio: false })
        if (cancelled) {
          acquired.getTracks().forEach((t) => t.stop())
          return
        }
        stream = acquired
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
      </div>
      <p role="status" className="text-sm font-medium text-text-muted">
        Aponte o QR do voucher para a câmera.
      </p>
      {cameras.length > 1 && (
        <button
          type="button"
          onClick={switchCamera}
          className="self-start inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card text-text-base hover:bg-page py-3 px-6 font-black uppercase"
        >
          <SwitchCamera size={18} aria-hidden="true" />
          Trocar câmera
        </button>
      )}
    </div>
  )
}
