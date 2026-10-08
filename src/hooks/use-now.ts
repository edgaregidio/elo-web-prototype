import { useEffect, useState } from 'react'

/**
 * O relógio, relido a cada `intervalMs` — para quem precisa de "agora" no
 * render (um prazo que vence, o "hoje" de um seletor de data) sem chamar
 * `Date.now()` durante o render.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
