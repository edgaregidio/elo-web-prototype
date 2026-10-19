// src/hooks/use-media-query.test.tsx
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMediaQuery } from './use-media-query'

function mockMatchMedia(initialMatches: boolean) {
  let matches = initialMatches
  let listener: (() => void) | undefined
  const mql = {
    get matches() {
      return matches
    },
    addEventListener: (_: 'change', cb: () => void) => {
      listener = cb
    },
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql))
  return {
    setMatches: (next: boolean) => {
      matches = next
      listener?.()
    },
  }
}

describe('useMediaQuery (PP-470)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reflete matchMedia().matches já no primeiro render', () => {
    mockMatchMedia(true)
    const { result } = renderHook(() => useMediaQuery('(max-width: 639px)'))
    expect(result.current).toBe(true)
  })

  it('atualiza quando o evento "change" dispara', () => {
    const { setMatches } = mockMatchMedia(false)
    const { result } = renderHook(() => useMediaQuery('(max-width: 639px)'))
    expect(result.current).toBe(false)
    act(() => setMatches(true))
    expect(result.current).toBe(true)
  })

  it('remove o listener ao desmontar', () => {
    mockMatchMedia(false)
    const removeEventListener = vi.fn()
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener }),
    )
    const { unmount } = renderHook(() => useMediaQuery('(max-width: 639px)'))
    unmount()
    expect(removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  })
})
