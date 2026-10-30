import { useEffect, useRef } from 'react'
import { useEscapeKey } from '../../hooks/use-escape-key'

const NON_TEXT_INPUTS = new Set([
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'image',
  'file',
  'range',
  'color',
])

/** Campo onde o operador está digitando: os atalhos da etapa não podem roubar a tecla. */
export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)
}

/**
 * A pistola é um teclado: digita o QR e termina com Enter, com poucos ms entre
 * as teclas. Um Enter nessa rajada não é decisão do operador.
 */
export const SCANNER_BURST_MS = 80

interface StepShortcuts {
  onEnter: () => void
  onEscape: () => void
  /** Falso com requisição em voo (ou sem ação na etapa): nada dispara. */
  enabled: boolean
}

/**
 * Atalhos de uma etapa do caixa (PP-670): Enter faz a ação principal, Esc
 * cancela/fecha. Ignorados em campo de texto, com modificador e em tecla
 * repetida. Enter sobre um botão/link fica por conta do próprio elemento (o
 * navegador já o aciona), senão a ação rodaria duas vezes.
 *
 * Enter que chega colado em outra tecla (rajada da pistola: uma segunda leitura
 * com o foco no botão, CRLF duplo) é descartado, inclusive sobre o botão: a
 * baixa é irreversível e não pode sair de uma leitura.
 */
export function useStepShortcuts({ onEnter, onEscape, enabled }: StepShortcuts) {
  // O chamador passa um closure novo a cada render; ele não pode reiniciar a
  // janela da rajada (`lastKeyAt`) nem religar o listener.
  const onEnterRef = useRef(onEnter)
  useEffect(() => {
    onEnterRef.current = onEnter
  }, [onEnter])

  useEscapeKey((event) => {
    if (event.defaultPrevented || isTextEntry(event.target)) return
    event.preventDefault()
    onEscape()
  }, enabled)

  useEffect(() => {
    if (!enabled) return
    // Começa em "agora": o Enter que fechou a leitura anterior (CRLF duplo) não passa.
    let lastKeyAt = performance.now()
    const handleKeyDown = (event: KeyboardEvent) => {
      const now = performance.now()
      const previousKeyAt = lastKeyAt
      lastKeyAt = now
      if (event.key !== 'Enter') return
      if (!isTextEntry(event.target) && now - previousKeyAt < SCANNER_BURST_MS) {
        // O clique nativo do botão focado só roda depois do keydown.
        event.preventDefault()
        return
      }
      if (event.repeat || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const target = event.target
      if (isTextEntry(target)) return
      if (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) return
      event.preventDefault()
      onEnterRef.current()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled])
}
