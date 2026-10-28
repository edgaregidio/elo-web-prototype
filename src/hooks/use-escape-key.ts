import { useEffect } from 'react'

/** `onEscape` recebe o evento para quem precisa olhar o alvo (ex.: ignorar campos de texto). */
export function useEscapeKey(onEscape: (event: KeyboardEvent) => void, active = true) {
  useEffect(() => {
    if (!active) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onEscape(event)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onEscape, active])
}
