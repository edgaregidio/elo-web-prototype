import { env } from '../../config/env'
import { handleMockRequest } from './router'

let installed = false

export function extractMockRoute(
  rawUrl: string,
): { path: string; searchParams: URLSearchParams } | null {
  const url = new URL(rawUrl, window.location.origin)

  if (url.pathname.startsWith('/__mock-storage__/')) {
    return { path: url.pathname, searchParams: url.searchParams }
  }

  // Em DEV, `createRequestUrl()` usa o proxy `/api` mesmo quando `VITE_API_URL` é `http://...`
  if (url.origin === window.location.origin) {
    if (url.pathname.startsWith('/api/')) {
      return { path: url.pathname.slice('/api'.length) || '/', searchParams: url.searchParams }
    }
    if (url.pathname === '/api') {
      return { path: '/', searchParams: url.searchParams }
    }
  }

  const apiBase = env.apiUrl
  if (/^https?:\/\//i.test(apiBase)) {
    const base = new URL(apiBase)
    if (url.origin !== base.origin) return null
    const basePath = base.pathname === '/' ? '' : base.pathname.replace(/\/$/, '')
    if (basePath && !url.pathname.startsWith(basePath)) return null
    const relativePath = url.pathname.slice(basePath.length) || '/'
    return { path: relativePath, searchParams: url.searchParams }
  }

  const prefix = apiBase.startsWith('/')
    ? apiBase.replace(/\/$/, '')
    : `/${apiBase.replace(/\/$/, '')}`
  if (url.origin === window.location.origin && url.pathname.startsWith(`${prefix}/`)) {
    return {
      path: url.pathname.slice(prefix.length) || '/',
      searchParams: url.searchParams,
    }
  }
  if (url.origin === window.location.origin && url.pathname === prefix) {
    return { path: '/', searchParams: url.searchParams }
  }

  return null
}

function patchXhrForMockStorage(): void {
  const OriginalOpen = XMLHttpRequest.prototype.open
  const OriginalSend = XMLHttpRequest.prototype.send
  const mockUrlMap = new WeakMap<XMLHttpRequest, string>()

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    const urlStr = typeof url === 'string' ? url : url.toString()
    if (urlStr.includes('/__mock-storage__/')) {
      mockUrlMap.set(this, urlStr)
    }
    return OriginalOpen.call(this, method, url, async ?? true, username ?? null, password ?? null)
  }

  XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
    if (mockUrlMap.has(this)) {
      window.setTimeout(() => {
        Object.defineProperty(this, 'status', { value: 200, configurable: true })
        Object.defineProperty(this, 'readyState', { value: 4, configurable: true })
        this.upload?.dispatchEvent(
          new ProgressEvent('progress', { lengthComputable: true, loaded: 100, total: 100 }),
        )
        this.dispatchEvent(new ProgressEvent('load'))
      }, 80)
      return
    }
    return OriginalSend.call(this, body)
  }
}

export function installMockApi(): void {
  if (installed || typeof window === 'undefined') return
  installed = true

  const originalFetch = window.fetch.bind(window)

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const route = extractMockRoute(urlStr)

    if (!route) {
      return originalFetch(input, init)
    }

    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    )

    // Pequeno atraso para simular latência real e permitir ver skeletons/estados de loading
    await new Promise((resolve) => window.setTimeout(resolve, 40))

    return handleMockRequest(method, route.path, route.searchParams, headers, init)
  }

  patchXhrForMockStorage()

  console.info(
    '%c[PAGANA MOCK API]%c Modo offline/fictício ativo. Contas demo: admin@gav.com.br | parceiro@gav.com.br | financeiro@gav.com.br (qualquer senha).',
    'background:#820AD1;color:#fff;padding:2px 6px;border-radius:4px;font-weight:bold',
    'color:inherit',
  )
}
