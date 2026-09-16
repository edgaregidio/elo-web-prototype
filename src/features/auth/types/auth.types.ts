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
  'establishmentWrites' | 'benefitWrites' | 'beneficiaryWrites' | 'coupleWriteThrough'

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
  /**
   * Os vínculos ATIVOS da própria sessão — o que a conta central enxerga.
   * Só em /auth/me. Ausente até a resposta chegar (ou numa API que ainda não
   * o devolve); vazio quer dizer "sem vínculo" (403 em tudo, a menos de
   * `pagana: true`).
   */
  memberships?: Membership[]
  /** Municípios efetivos da sessão — os próprios ou derivados das unidades. Só em /auth/me. */
  cities?: UserCity[]
}

export interface MembershipCompany {
  id: string
  name: string
}

export interface MembershipUnit {
  id: string
  name: string
}

export interface Membership {
  company: MembershipCompany
  /**
   * Empresa INTEIRA, inclusive unidades criadas depois. Quando true, `units`
   * vem vazio e significa "todas", não "nenhuma".
   */
  allUnits: boolean
  /** As unidades nomeadas pelo vínculo, já filtradas às ativas. */
  units: MembershipUnit[]
}

export interface UserCity {
  id: string
  name: string
  uf: string
}
