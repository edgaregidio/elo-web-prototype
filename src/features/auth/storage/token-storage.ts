import type { AuthTokens, JWTPayload, User } from '../types/auth.types'

const ACCESS_TOKEN_KEY = 'pagana_access_token'
const REFRESH_TOKEN_KEY = 'pagana_refresh_token'

export function getTokens(): AuthTokens | null {
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY)
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)

  if (!accessToken || !refreshToken) {
    return null
  }

  return { accessToken, refreshToken }
}

export function saveTokens(tokens: AuthTokens): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

export function parseJwt(token: string): JWTPayload | null {
  try {
    if (token.split('.').length !== 3) return null

    const base64Url = token.split('.')[1]
    if (!base64Url) return null

    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
    const jsonPayload = decodeURIComponent(
      window
        .atob(base64)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(''),
    )

    return JSON.parse(jsonPayload) as JWTPayload
  } catch {
    return null
  }
}

export function getUserFromToken(token: string): User | null {
  const payload = parseJwt(token)
  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    typeof payload.tenant !== 'string' ||
    payload.tenant.length === 0 ||
    (payload.establishmentId !== null && typeof payload.establishmentId !== 'string') ||
    !Array.isArray(payload.permissions) ||
    !payload.permissions.every((permission) => typeof permission === 'string') ||
    typeof payload.tokenVersion !== 'number' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number'
  ) {
    return null
  }

  return {
    id: payload.sub,
    tenant: payload.tenant,
    establishmentId: payload.establishmentId,
    permissions: payload.permissions ?? [],
    name: payload.name ?? null,
    email: payload.email ?? null,
    role: payload.role ?? null,
    login: payload.login ?? null,
    pagana: payload.pagana ?? false,
  }
}

export function isTokenExpired(token: string): boolean {
  const payload = parseJwt(token)
  if (!payload || !payload.exp) return true

  // exp em segundos -> converter para ms com margem de segurança de 10s
  return Date.now() >= payload.exp * 1000 - 10_000
}

export function validateAuthTokens(tokens: AuthTokens): User | null {
  if (
    typeof tokens.accessToken !== 'string' ||
    tokens.accessToken.length === 0 ||
    typeof tokens.refreshToken !== 'string' ||
    tokens.refreshToken.length === 0 ||
    isTokenExpired(tokens.accessToken)
  ) {
    return null
  }

  return getUserFromToken(tokens.accessToken)
}

/**
 * Par que ACABOU de chegar do servidor (login, troca de senha, refresh): só a
 * forma é conferida. O `exp` não é comparado com o relógio local — o servidor
 * acabou de emitir o token, e um relógio adiantado recusaria um par válido.
 * O `exp` só serve para decidir renovação (`validateAuthTokens`).
 */
export function readFreshTokens(tokens: AuthTokens): User | null {
  if (
    typeof tokens?.accessToken !== 'string' ||
    tokens.accessToken.length === 0 ||
    typeof tokens.refreshToken !== 'string' ||
    tokens.refreshToken.length === 0
  ) {
    return null
  }
  return getUserFromToken(tokens.accessToken)
}
