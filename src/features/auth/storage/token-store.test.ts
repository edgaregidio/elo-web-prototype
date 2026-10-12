import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTokens, readEndReason, saveTokens } from './token-store'

describe('token-store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('a limpeza grava o motivo ANTES de remover o par (quem ouve a remoção já o lê)', () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' })
    const reasonsAtRemoval: (string | null)[] = []
    const removeItem = Storage.prototype.removeItem
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key) {
      reasonsAtRemoval.push(readEndReason())
      removeItem.call(this, key)
    })
    clearTokens('expired')
    expect(reasonsAtRemoval).toEqual(['expired', 'expired'])
  })
})
