import { useCallback, useSyncExternalStore } from 'react'
import { env } from '../../config/env'
import type { BeforeInstallPromptEvent } from './types'

/**
 * Instalação do PWA (PP-687). `beforeinstallprompt` dispara UMA vez, logo no
 * carregamento, antes de qualquer menu montar: um listener dentro do componente
 * perderia o evento. Por isso ele é capturado aqui, no módulo, assim que o
 * bundle carrega, e o hook só lê o estado (`useSyncExternalStore`).
 */
interface InstallState {
  deferred: BeforeInstallPromptEvent | null
  installed: boolean
}

let state: InstallState = { deferred: null, installed: false }
const listeners = new Set<() => void>()

function setState(next: InstallState) {
  state = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function onBeforeInstallPrompt(event: BeforeInstallPromptEvent) {
  // Sem isto o Chrome mostra a mini-barra dele; o prompt passa a ser nosso.
  event.preventDefault()
  setState({ ...state, deferred: event })
}

function onAppInstalled() {
  setState({ deferred: null, installed: true })
}

// Só com a área do parceiro ligada: sem a flag o painel da GAV não pode ter o
// prompt do navegador interceptado por um botão que ele nem mostra.
if (typeof window !== 'undefined' && env.partnerWeb) {
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
  window.addEventListener('appinstalled', onAppInstalled)
}

/** Só para teste: o estado vive no módulo e não pode vazar entre casos. */
export function resetInstallPromptStore() {
  state = { deferred: null, installed: false }
  listeners.forEach((listener) => listener())
}

/** Aberto como app instalado (Chrome/Android/desktop ou iOS)? */
function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const displayModeStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return displayModeStandalone || iosStandalone
}

/**
 * Safari no iPhone/iPad. Os outros navegadores do iOS (Chrome, Firefox, Edge,
 * Opera) levam `CriOS`/`FxiOS`/`EdgiOS`/`OPiOS` no user agent e instalam por
 * outro caminho, então ficam de fora: a instrução do diálogo é a do Safari.
 * O iPadOS moderno se identifica como Mac, daí o teste de toque.
 */
function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const ios =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)
}

export interface InstallPrompt {
  /** O navegador entregou o prompt nativo e ele ainda não foi usado. */
  canPrompt: boolean
  /** Safari no iOS: não há evento, só a instrução "Adicionar à Tela de Início". */
  isIos: boolean
  /** Já instalado ou aberto como app (modo standalone). */
  isInstalled: boolean
  /** Abre o prompt nativo. `true` se o usuário aceitou. */
  prompt: () => Promise<boolean>
}

export function useInstallPrompt(): InstallPrompt {
  const { deferred, installed } = useSyncExternalStore(subscribe, () => state)

  const prompt = useCallback(async () => {
    const event = state.deferred
    if (!event) return false
    let accepted = false
    try {
      await event.prompt()
      const { outcome } = await event.userChoice
      accepted = outcome === 'accepted'
    } catch {
      // Evento já usado ou sem gesto do usuário: tratado como recusa.
    } finally {
      // O evento só serve uma vez; se recusou, o navegador dispara outro depois.
      setState({ deferred: null, installed: state.installed || accepted })
    }
    return accepted
  }, [])

  return {
    canPrompt: deferred !== null,
    isIos: isIosSafari(),
    isInstalled: installed || isStandalone(),
    prompt,
  }
}
