let context: AudioContext | null = null

/**
 * Bipe curto de feedback da leitura pela webcam: agudo ao ler o QR, grave ao
 * recusá-lo. Sem Web Audio, ou com o navegador bloqueando o som, não faz nada.
 */
export function playScanBeep(kind: 'ok' | 'error'): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    context ??= new Ctor()
    if (context.state === 'suspended') void context.resume()
    const osc = context.createOscillator()
    const gain = context.createGain()
    const now = context.currentTime
    osc.frequency.value = kind === 'ok' ? 880 : 220
    gain.gain.setValueAtTime(0.15, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'ok' ? 0.12 : 0.25))
    osc.connect(gain).connect(context.destination)
    osc.start(now)
    osc.stop(now + (kind === 'ok' ? 0.12 : 0.25))
  } catch {
    // Som é só um reforço; a leitura segue sem ele.
  }
}
