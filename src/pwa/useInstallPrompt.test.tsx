import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BeforeInstallPromptEvent } from './types'
vi.mock('../../config/env', () => ({ env: { partnerWeb: true } }))

import { resetInstallPromptStore, useInstallPrompt } from './useInstallPrompt'

const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IOS_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0 Mobile/15E148 Safari/604.1'

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true })
}

function mockStandalone(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === '(display-mode: standalone)' && matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

function installEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent
  event.prompt = vi.fn().mockResolvedValue(undefined)
  event.userChoice = Promise.resolve({ outcome, platform: 'web' })
  return event
}

const originalUserAgent = window.navigator.userAgent
const originalMatchMedia = window.matchMedia

describe('useInstallPrompt (PP-687)', () => {
  beforeEach(() => {
    resetInstallPromptStore()
    mockStandalone(false)
    setUserAgent(originalUserAgent)
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    setUserAgent(originalUserAgent)
  })

  it('sem evento, fora do iOS e fora do standalone, não oferece nada', () => {
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current).toMatchObject({ canPrompt: false, isIos: false, isInstalled: false })
  })

  it('captura beforeinstallprompt (e bloqueia a mini-barra do navegador)', () => {
    const { result } = renderHook(() => useInstallPrompt())
    const event = installEvent('accepted')

    act(() => {
      window.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(true)
    expect(result.current.canPrompt).toBe(true)
  })

  it('prompt() abre o prompt nativo e, aceito, marca como instalado', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    const event = installEvent('accepted')
    act(() => {
      window.dispatchEvent(event)
    })

    let accepted = false
    await act(async () => {
      accepted = await result.current.prompt()
    })

    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(accepted).toBe(true)
    expect(result.current.canPrompt).toBe(false)
    expect(result.current.isInstalled).toBe(true)
  })

  it('prompt() recusado consome o evento mas não marca como instalado', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    act(() => {
      window.dispatchEvent(installEvent('dismissed'))
    })

    await act(async () => {
      await result.current.prompt()
    })

    expect(result.current.canPrompt).toBe(false)
    expect(result.current.isInstalled).toBe(false)
  })

  it('prompt() que rejeita (evento já usado) descarta o evento em vez de deixar o item preso', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    const event = installEvent('accepted')
    event.prompt = vi.fn().mockRejectedValue(new DOMException('já usado', 'InvalidStateError'))
    act(() => {
      window.dispatchEvent(event)
    })
    let accepted = true
    await act(async () => {
      accepted = await result.current.prompt()
    })
    expect(accepted).toBe(false)
    expect(result.current.canPrompt).toBe(false)
  })

  it('prompt() sem evento guardado não faz nada', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    let accepted = true
    await act(async () => {
      accepted = await result.current.prompt()
    })
    expect(accepted).toBe(false)
  })

  it('appinstalled esconde o prompt e marca como instalado', () => {
    const { result } = renderHook(() => useInstallPrompt())
    act(() => {
      window.dispatchEvent(installEvent('accepted'))
    })
    expect(result.current.canPrompt).toBe(true)

    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })

    expect(result.current.canPrompt).toBe(false)
    expect(result.current.isInstalled).toBe(true)
  })

  it('detecta o modo standalone por display-mode', () => {
    mockStandalone(true)
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.isInstalled).toBe(true)
  })

  it('detecta o modo standalone do iOS por navigator.standalone', () => {
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true })
    try {
      const { result } = renderHook(() => useInstallPrompt())
      expect(result.current.isInstalled).toBe(true)
    } finally {
      delete (window.navigator as { standalone?: boolean }).standalone
    }
  })

  it('detecta o Safari do iPhone pelo user agent', () => {
    setUserAgent(IOS_SAFARI_UA)
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.isIos).toBe(true)
    expect(result.current.canPrompt).toBe(false)
  })

  it('não trata o Chrome do iOS como Safari', () => {
    setUserAgent(IOS_CHROME_UA)
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.isIos).toBe(false)
  })
})
