export interface LoginCredentials {
  login: string
  password: string
}

export interface RefreshTokenCredentials {
  refreshToken: string
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export type UserRoleType = string | { id?: string; name: string } | null

export interface JWTPayload {
  sub: string
  tenant: string
  establishmentId: string | null
  permissions: string[]
  tokenVersion: number
  iat: number
  exp: number
  name?: string | null
  email?: string | null
  role?: UserRoleType
  login?: string | null
  pagana?: boolean
}

export type CapabilityName =
  | 'establishmentWrites'
  | 'benefitWrites'
  | 'beneficiaryWrites'
  | 'coupleWriteThrough'

export interface User {
  id: string
  tenant: string
  establishmentId: string | null
  establishment?: {
    id: string
    name: string
  } | null
  permissions: string[]
  name?: string | null
  email?: string | null
  role?: UserRoleType
  login?: string | null
  pagana?: boolean
  // Ausente em toda resposta exceto /auth/me — a API só o inclui ali
  // (spread condicional em toUserResponse). Por-deployment, não por-conta.
  capabilities?: {
    establishmentWrites: boolean
    benefitWrites: boolean
    beneficiaryWrites: boolean
    coupleWriteThrough: boolean
  }
}
