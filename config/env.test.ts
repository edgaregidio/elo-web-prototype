import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// `env` é avaliado na importação, então cada caso reimporta o módulo depois de
// ajustar as variáveis.
async function loadEnv() {
  vi.resetModules()
  return (await import('./env')).env
}

describe('env.partnerWeb (VITE_PARTNER_WEB)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', 'https://api.test.invalid/')
    vi.stubEnv('VITE_API_TIMEOUT_MS', '15000')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('vale false quando a variável está ausente', async () => {
    vi.stubEnv('VITE_PARTNER_WEB', '')
    expect((await loadEnv()).partnerWeb).toBe(false)
  })

  it.each(['true', '1', ' true '])('vale true com %j', async (value) => {
    vi.stubEnv('VITE_PARTNER_WEB', value)
    expect((await loadEnv()).partnerWeb).toBe(true)
  })

  it.each(['false', '0'])('vale false com %j', async (value) => {
    vi.stubEnv('VITE_PARTNER_WEB', value)
    expect((await loadEnv()).partnerWeb).toBe(false)
  })

  it.each(['ture', 'yes', '2'])('lança com mensagem clara para %j', async (value) => {
    vi.stubEnv('VITE_PARTNER_WEB', value)
    await expect(loadEnv()).rejects.toThrow(/VITE_PARTNER_WEB.*true, false, 1 ou 0/)
  })
})
