/** O perfil do operador (`EstablishmentUserResponseDto.profile`). */
export interface TeamProfile {
  name: string
  label: string
}

/**
 * `EstablishmentUserResponseDto` (voucher-api, `establishment-users.controller.ts`).
 * Só operadores do estabelecimento (`PARTNER_OPERATOR`).
 */
export interface TeamMember {
  id: string
  name: string | null
  /** DEPRECADO (PP-250): cópia do `email`. Leia `email`. */
  login: string
  /** O e-mail do operador — é com ele que se entra (PP-250/PP-437). */
  email: string | null
  /** E-mail novo pedido e ainda não confirmado; o `email` atual segue valendo. */
  pendingEmail?: string | null
  emailVerified?: boolean
  emailVerifiedAt?: string | null
  /** E.164. */
  phone: string | null
  profile: TeamProfile
  active: boolean
  /** Só governa o canal do aplicativo móvel; o acesso web obedece a `active`. */
  appAccessEnabled: boolean
}

export interface ListTeamParams {
  search?: string
  active?: boolean
  /** Padrão 50, máximo 200 na API. */
  limit?: number
  offset?: number
}

export interface TeamPage {
  items: TeamMember[]
  limit: number
  offset: number
  total: number
}
