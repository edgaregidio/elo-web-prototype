/**
 * O que a tela de login coleta (PP-250): a conta é nomeada pelo e-mail. No fio
 * ele vai como `login` durante a transição (PP-424, ver `loginApi`).
 */
export interface LoginCredentials {
  email: string
  password: string
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export type PasswordChangeReason = 'ADMIN_RESET' | 'TEMPORARY_PASSWORD'

/**
 * `POST /auth/login` de uma conta que precisa definir senha nova (PP-41/42).
 * Sem `accessToken`: o `passwordChangeToken` só serve para
 * `POST /auth/change-password` e nunca vira sessão.
 */
export interface PasswordChangeRequired {
  mustChangePassword: true
  reason: PasswordChangeReason
  passwordChangeToken: string
}

export type LoginResponse = AuthTokens | PasswordChangeRequired

/**
 * `POST /auth/password-reset/request` (PP-40): o 202 de sempre
 * (`PasswordResetAcceptedDto`), com a frase neutra e a validade do link.
 */
export interface PasswordResetAccepted {
  message?: string
  expiresInMinutes?: number
}

/**
 * Corpo vazio (204, resposta sem JSON) não é troca pendente: segue como par e
 * cai em "Resposta de autenticação inválida" na leitura dos tokens.
 */
export function isPasswordChangeRequired(
  response: LoginResponse | null | undefined,
): response is PasswordChangeRequired {
  return (response as PasswordChangeRequired | null | undefined)?.mustChangePassword === true
}

/**
 * `POST /auth/email-verification` (PP-247): o 202 do pedido de link, com a
 * validade em horas (`EmailVerificationAcceptedDto`).
 */
export interface EmailVerificationAccepted {
  message?: string
  expiresInHours?: number
}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
  confirmPassword: string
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

export type CapabilityName = 'coupleWriteThrough'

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
  /** PP-736: URL pré-assinada da foto; `null` sem foto. Só `/auth/me` devolve. */
  avatarUrl?: string | null
  /** PP-747: telefone em E.164 (`/auth/me`); `null` sem telefone. */
  phone?: string | null
  pagana?: boolean
  /**
   * PP-247: o `email` ATUAL da conta foi confirmado pelo link? `false` também
   * sem e-mail. Ausente no usuário lido do token (antes do `/auth/me`) e numa
   * API anterior à PP-247 — e ausente não é "não validado": o aviso só
   * aparece com `false` explícito.
   */
  emailVerified?: boolean
  /** Quando o e-mail atual foi confirmado; `null` sempre que `emailVerified` é `false`. */
  emailVerifiedAt?: string | null
  /**
   * A validação de e-mail está LIGADA neste ambiente (`/auth/me`; a chave é
   * `EMAIL_VERIFICATION_URL` na API)? Desligada, nenhuma conta é validada e
   * o reenvio não manda nada: o aviso do topo, o reenvio e o selo
   * "Validado / Não validado" só aparecem com `true` explícito. Ausente no
   * token e numa API anterior — ausente é "desligada".
   */
  emailVerificationEnabled?: boolean
  /**
   * PP-250: o e-mail novo que um administrador pediu para a conta, à espera da
   * confirmação pelo link enviado a ele; `null` sem troca pendente. Até lá o
   * `email` atual continua sendo o de entrar. Ausente no token e numa API
   * anterior à PP-250.
   */
  pendingEmail?: string | null
  // Ausente em toda resposta exceto /auth/me — a API só o inclui ali
  // (spread condicional em toUserResponse). Por-deployment, não por-conta.
  capabilities?: {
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
  /**
   * PP-91: o contador de não lidas da caixa de notificações, só em /auth/me
   * (bloco self-only, como `capabilities`). Semeia o sino até o primeiro poll;
   * ausente numa API anterior à PP-89.
   */
  notifications?: { unreadCount: number }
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
