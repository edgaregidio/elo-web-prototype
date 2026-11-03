/**
 * Evento não padronizado (Chrome, Edge, Android) que o navegador dispara quando
 * o site é instalável. Não existe em `lib.dom`, por isso é declarado aqui.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent
  }
}
