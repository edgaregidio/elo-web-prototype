import { useEffect, useState } from 'react'

/**
 * Segundos que faltam para a validade da senha temporária, a partir de
 * `expiresInSeconds` (que o servidor já calcula, PP-243). Relógio LOCAL: o
 * prazo é a hora em que a resposta chegou + `expiresInSeconds`, então não
 * depende de acertar o relógio com o servidor. `null` sem prazo legível.
 */
export function useCountdown(expiresInSeconds: number | null | undefined): number | null {
  const valid = typeof expiresInSeconds === 'number' && Number.isFinite(expiresInSeconds)
  const [deadlineMs] = useState(() => (valid ? Date.now() + expiresInSeconds * 1000 : null))
  const [remaining, setRemaining] = useState<number | null>(() =>
    valid ? Math.max(0, Math.floor(expiresInSeconds)) : null,
  )

  useEffect(() => {
    if (deadlineMs === null) return
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)))
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [deadlineMs])

  return remaining
}

/** `1 h 59 min 05 s` / `4 min 09 s` / `12 s`. */
export function formatCountdown(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hours > 0) return `${hours} h ${pad(minutes)} min ${pad(seconds)} s`
  if (minutes > 0) return `${minutes} min ${pad(seconds)} s`
  return `${seconds} s`
}
