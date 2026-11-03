import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { registerSW, updateSW, actionable } = vi.hoisted(() => {
  const updateSW = vi.fn().mockResolvedValue(undefined)
  return { registerSW: vi.fn(() => updateSW), updateSW, actionable: vi.fn() }
})

vi.mock('virtual:pwa-register', () => ({ registerSW }))
vi.mock('../components/@core/CustomToast', () => ({ notify: { actionable } }))

import {
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_TOAST_ID,
  removeServiceWorkers,
  useServiceWorkerUpdate,
} from './useServiceWorkerUpdate'

function lastOptions() {
  const calls = registerSW.mock.calls as unknown as [
    { onNeedRefresh: () => void; onRegisteredSW: (url: string, r?: unknown) => void },
  ][]
  return calls[calls.length - 1][0]
}

describe('useServiceWorkerUpdate (PP-685)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('não registra o service worker com a flag do parceiro desligada', () => {
    renderHook(() => useServiceWorkerUpdate(false))
    expect(registerSW).not.toHaveBeenCalled()
  })

  describe('com a flag desligada, desfaz o que um deploy anterior instalou', () => {
    const unregister = vi.fn().mockResolvedValue(true)
    const cacheDelete = vi.fn().mockResolvedValue(true)

    beforeEach(() => {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: { getRegistrations: vi.fn().mockResolvedValue([{ unregister }, { unregister }]) },
      })
      vi.stubGlobal('caches', { keys: vi.fn().mockResolvedValue(['a', 'b']), delete: cacheDelete })
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'serviceWorker')
    })

    it('desregistra os service workers e apaga os caches', async () => {
      await removeServiceWorkers()
      expect(unregister).toHaveBeenCalledTimes(2)
      expect(cacheDelete).toHaveBeenCalledWith('a')
      expect(cacheDelete).toHaveBeenCalledWith('b')
    })

    it('o hook dispara a limpeza uma vez, só com a flag desligada', async () => {
      unregister.mockClear()
      const { rerender } = renderHook(() => useServiceWorkerUpdate(false))
      rerender()
      await vi.waitFor(() => expect(unregister).toHaveBeenCalledTimes(2))
    })

    it('não propaga falha do navegador', async () => {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: { getRegistrations: vi.fn().mockRejectedValue(new Error('boom')) },
      })
      await expect(removeServiceWorkers()).resolves.toBeUndefined()
    })
  })

  it('não mexe em service worker nenhum com a flag ligada', () => {
    const getRegistrations = vi.fn()
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistrations },
    })
    renderHook(() => useServiceWorkerUpdate(true))
    expect(getRegistrations).not.toHaveBeenCalled()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('registra uma vez com a flag ligada e não avisa antes de haver versão nova', () => {
    const { rerender } = renderHook(() => useServiceWorkerUpdate(true))
    rerender()
    expect(registerSW).toHaveBeenCalledTimes(1)
    expect(actionable).not.toHaveBeenCalled()
  })

  it('mostra o aviso persistente quando há versão nova, sem recarregar sozinho', () => {
    renderHook(() => useServiceWorkerUpdate(true))
    lastOptions().onNeedRefresh()

    expect(actionable).toHaveBeenCalledTimes(1)
    const [id, message, action] = actionable.mock.calls[0] as [
      string,
      string,
      { label: string; onClick: () => void },
    ]
    expect(id).toBe(UPDATE_TOAST_ID)
    expect(message).toBe('Nova versão disponível')
    expect(action.label).toBe('Recarregar')
    expect(updateSW).not.toHaveBeenCalled()
  })

  it('só aplica a atualização ao clicar em "Recarregar"', () => {
    renderHook(() => useServiceWorkerUpdate(true))
    lastOptions().onNeedRefresh()
    const action = (actionable.mock.calls[0] as [string, string, { onClick: () => void }])[2]

    action.onClick()

    expect(updateSW).toHaveBeenCalledWith(true)
  })

  it('app aberto o turno inteiro: pergunta por versão nova a cada 5 min e ao voltar a ficar visível', () => {
    vi.useFakeTimers()
    try {
      const update = vi.fn().mockResolvedValue(undefined)
      renderHook(() => useServiceWorkerUpdate(true))
      lastOptions().onRegisteredSW('/sw.js', { update })
      expect(update).not.toHaveBeenCalled()

      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
      expect(update).toHaveBeenCalledTimes(1)

      document.dispatchEvent(new Event('visibilitychange'))
      expect(update).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('offline: a checagem falha em silêncio', async () => {
    const update = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    renderHook(() => useServiceWorkerUpdate(true))
    lastOptions().onRegisteredSW('/sw.js', { update })
    document.dispatchEvent(new Event('visibilitychange'))
    await Promise.resolve()
    expect(update).toHaveBeenCalled()
  })
})
