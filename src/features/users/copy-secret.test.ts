import { afterEach, describe, expect, it, vi } from 'vitest'
import { copySecret } from './copy-secret'
import { notify } from '../../components/@core/CustomToast'

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const messages = { success: 'ok', failure: 'falhou' }

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('copySecret', () => {
  it('copia, avisa e devolve true', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await expect(copySecret('s3nha', messages)).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('s3nha')
    expect(notify.success).toHaveBeenCalledWith('Senha copiada', 'ok')
  })

  it('falha na área de transferência: avisa o erro e devolve false', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('negado')) },
    })
    await expect(copySecret('s3nha', messages)).resolves.toBe(false)
    expect(notify.error).toHaveBeenCalledWith('Erro ao copiar', 'falhou')
  })
})
