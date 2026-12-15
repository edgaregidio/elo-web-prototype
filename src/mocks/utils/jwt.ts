export interface MockJwtPayload {
  sub: string
  tenant: string
  establishmentId: string | null
  permissions: string[]
  tokenVersion: number
  iat: number
  exp: number
  name?: string | null
  email?: string | null
  login?: string | null
  role?: string | { id?: string; name: string } | null
  pagana?: boolean
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

export function createMockJwt(
  payload: Omit<MockJwtPayload, 'iat' | 'exp'>,
  expiresInSeconds = 60 * 60 * 24 * 7,
): string {
  const now = Math.floor(Date.now() / 1000)
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = toBase64Url(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + expiresInSeconds,
    }),
  )
  return `${header}.${body}.mock-signature`
}

export function decodeMockJwt(token: string): MockJwtPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    return JSON.parse(fromBase64Url(parts[1])) as MockJwtPayload
  } catch {
    return null
  }
}

export function extractBearerUserId(headers: Headers): string | null {
  const auth = headers.get('authorization') ?? headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return null
  const token = auth.slice('Bearer '.length).trim()
  const payload = decodeMockJwt(token)
  return payload?.sub ?? null
}
