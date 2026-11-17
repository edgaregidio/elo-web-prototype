import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { QrCode, X } from 'lucide-react'
import { isRetryable, normalizeError } from '../../../lib/errors'
import { CameraScanner } from './CameraScanner'
import { normalizeScan } from '../normalize-scan'
import { VOUCHER_CODE_LENGTH } from '../voucher-code'
import type { ScanInput } from '../types/validation.types'

/** O mesmo payload lido de novo dentro desta janela é ignorado. */
export const SAME_PAYLOAD_COOLDOWN_MS = 3_000
/** Entre tentativas após falha transitória (rede/servidor). */
export const RETRY_INTERVAL_MS = 10_000

export const CODE_NOT_ALLOWED_MESSAGE = 'Para dar baixa, leia o QR; para só conferir, use Consultar'
export const UNRECOGNIZED_SCAN_MESSAGE = 'Leitura não reconhecida. Leia o QR do voucher de novo.'

interface QrInputProps {
  /** Código digitado só vale com `canConsumeByCode`. */
  canConsumeByCode: boolean
  /**
   * O placeholder diz que o campo aceita o código digitado (PP-881). Separado de
   * `canConsumeByCode` de propósito: o lote liga `canConsumeByCode` só para o
   * código chegar ao `onRead` dele, que o recusa, e não pode anunciar o código.
   */
  showCodeHint?: boolean
  /** Faz a leitura; rejeita com o erro cru. O erro já é apresentado por quem chama. */
  onRead: (scan: ScanInput) => Promise<unknown>
  /** `webcam` troca o campo pela câmera; a leitura segue o mesmo caminho e as mesmas guardas. */
  source?: 'gun' | 'webcam'
  /** Webcam: QR que acabou de levar a outra etapa, ignorado até sair do quadro. */
  blockedPayload?: string | null
  /** Webcam: caminho de volta à pistola quando a câmera não abre. */
  onUseGun?: () => void
}

/**
 * Campo único em "modo pistola" (a pistola é um teclado que termina com Enter
 * ou Tab): foco automático, Enter/Tab dispara, Esc limpa. Normaliza o payload,
 * recusa código sem permissão (sem chamar a API) e protege contra leitura
 * duplicada (requisição em voo, mesmo payload em 3 s). Após falha transitória
 * mantém o payload no campo e tenta de novo a cada 10 s.
 */
export function QrInput({
  canConsumeByCode,
  showCodeHint = false,
  onRead,
  source = 'gun',
  blockedPayload = null,
  onUseGun = () => {},
}: QrInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const codeHintId = useId()
  const inFlight = useRef(false)
  const last = useRef<{ key: string; at: number } | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mounted = useRef(true)
  const submitRef = useRef<(raw: string, isRetry?: boolean) => Promise<void>>(async () => {})
  const [value, setValue] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  const clearRetry = useCallback(() => {
    if (retryTimer.current !== null) {
      clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    inputRef.current?.focus()
    return () => {
      mounted.current = false
      clearRetry()
    }
  }, [clearRetry])

  const submit = useCallback(
    async (raw: string, isRetry = false) => {
      if (inFlight.current) return
      const normalized = normalizeScan(raw)
      if (!normalized.ok) {
        if (raw.trim()) setMessage(UNRECOGNIZED_SCAN_MESSAGE)
        return
      }
      const { scan } = normalized
      if (scan.method === 'CODE' && !canConsumeByCode) {
        setMessage(CODE_NOT_ALLOWED_MESSAGE)
        return
      }
      const key = scan.method === 'QR' ? scan.qr_payload : scan.code
      const now = Date.now()
      if (
        !isRetry &&
        last.current?.key === key &&
        now - last.current.at < SAME_PAYLOAD_COOLDOWN_MS
      ) {
        return
      }
      clearRetry()
      inFlight.current = true
      last.current = { key, at: now }
      setMessage(null)
      setChecking(true)
      try {
        await onRead(scan)
        if (mounted.current) setValue('')
      } catch (error) {
        if (!mounted.current) return
        if (isRetryable(normalizeError(error))) {
          setValue(key)
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null
            void submitRef.current(key, true)
          }, RETRY_INTERVAL_MS)
        } else {
          setValue('')
        }
      } finally {
        inFlight.current = false
        if (mounted.current) {
          setChecking(false)
          inputRef.current?.focus()
        }
      }
    },
    [canConsumeByCode, onRead, clearRetry],
  )

  useEffect(() => {
    submitRef.current = submit
  }, [submit])

  const clear = () => {
    clearRetry()
    setValue('')
    setMessage(null)
    inputRef.current?.focus()
  }

  const webcam = source === 'webcam'

  return (
    <div className="flex flex-col gap-2">
      {webcam && (
        <CameraScanner
          onRead={(payload) => void submit(payload)}
          blockedPayload={blockedPayload}
          canConsumeByCode={canConsumeByCode}
          onUseGun={onUseGun}
          status={message ? 'invalid' : checking ? 'checking' : undefined}
        />
      )}
      {!webcam && (
        <div className="relative">
          <QrCode
            className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
            size={18}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            aria-label="Leitura do QR"
            // O placeholder não é lido com confiança quando há aria-label: a dica
            // do código também vai na descrição acessível.
            aria-describedby={showCodeHint ? codeHintId : undefined}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={value}
            onChange={(e) => {
              clearRetry()
              setValue(e.target.value)
              if (message) setMessage(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Tab') {
                // Tab da pistola não pode tirar o foco do campo.
                if (e.key === 'Tab' && !value) return
                e.preventDefault()
                void submit(value)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                clear()
              }
            }}
            placeholder={
              showCodeHint
                ? // A dica vem primeiro: no celular o placeholder é cortado no fim.
                  `Digite o código (${VOUCHER_CODE_LENGTH} caracteres) ou leia o QR`
                : 'Aponte a pistola para o QR do voucher'
            }
            className="min-h-11 w-full rounded-xl border border-border bg-card py-4 pl-12 pr-12 font-mono text-base text-text-base outline-none transition-all focus:border-primary"
          />
          {showCodeHint && (
            <span id={codeHintId} className="sr-only">
              {`Aceita o código do voucher (${VOUCHER_CODE_LENGTH} caracteres) digitado, seguido de Enter.`}
            </span>
          )}
          {value && (
            <button
              type="button"
              onClick={clear}
              aria-label="Limpar leitura"
              className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center text-text-muted hover:text-text-base transition-colors"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {message && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {message}
        </p>
      )}
    </div>
  )
}
