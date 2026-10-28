import { useEffect } from 'react'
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
 */
export function useStepShortcuts({ onEnter, onEscape, enabled }: StepShortcuts) {
  useEscapeKey((event) => {
    if (event.defaultPrevented || isTextEntry(event.target)) return
    event.preventDefault()
    onEscape()
  }, enabled)

  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const target = event.target
      if (isTextEntry(target)) return
      if (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) return
      event.preventDefault()
      onEnter()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, onEnter])
}
