import { expect, test } from '@playwright/test'

// Nenhuma resposta de API pode ficar no cache do service worker (PP-685).
//
// PRÉ-REQUISITOS (ver e2e/README.md): o ambiente apontado por E2E_BASE_URL
// precisa ter o service worker registrado, isto é, build com VITE_PARTNER_WEB
// ligada (staging, ou `npm run build && npm run preview` com a flag). Sem
// service worker o spec é pulado, não falha. E2E_API_URL é opcional: a URL
// absoluta da API do ambiente, para também chamá-la e conferir o cache.
const API_URL = process.env.E2E_API_URL

test.use({ storageState: { cookies: [], origins: [] } })

test('o service worker não guarda nada de /api em cache', async ({ page }) => {
  await page.goto('/login')

  const registered = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000))
    return (await Promise.race([navigator.serviceWorker.ready, timeout])) !== null
  })
  test.skip(!registered, 'service worker não registrado (VITE_PARTNER_WEB desligada?)')

  // Recarrega já controlado pelo SW: só então as requisições passam por ele.
  await page.reload()
  await page.evaluate(async (apiUrl) => {
    const targets = ['/api/auth/me', ...(apiUrl ? [`${apiUrl}/auth/me`] : [])]
    for (const target of targets) {
      // 401/404/CORS não importam: o que se testa é o que sobra em `caches`.
      await fetch(target).catch(() => undefined)
    }
  }, API_URL)

  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) urls.push(request.url)
    }
    return urls
  })

  expect(cached.length, 'a casca do app deveria estar em cache').toBeGreaterThan(0)
  for (const url of cached) {
    expect(new URL(url).pathname, url).not.toMatch(/^\/api(\/|$)/)
    if (API_URL) expect(url.startsWith(API_URL), url).toBe(false)
  }
})
