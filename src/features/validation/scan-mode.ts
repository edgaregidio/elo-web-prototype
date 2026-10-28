export type ScanMode = 'gun' | 'webcam'

const STORAGE_KEY = 'pagana.partner.scan-mode'

/** Escolha de entrada lembrada neste navegador (conveniência; sem storage vale a pistola). */
export function readScanMode(): ScanMode {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'webcam' ? 'webcam' : 'gun'
  } catch {
    return 'gun'
  }
}

export function writeScanMode(mode: ScanMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Storage bloqueado: a escolha só vale nesta sessão da página.
  }
}
