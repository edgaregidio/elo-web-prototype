import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import type { Role } from '../../roles/types/role.types'

export interface User {
  id: string
  /**
   * DEPRECATED (PP-250): uma cópia do `email` desde que o e-mail virou a
   * credencial; um valor legado numa conta antiga sem e-mail. A identidade é
   * o `email` — a tela não mostra mais o `login`.
   */
  login: string
  name: string | null
  /** O e-mail da conta — o que se digita para entrar (PP-250). `null` só numa conta legada. */
  email: string | null
  /**
   * PP-250: o e-mail novo pedido por um administrador, à espera da confirmação
   * pelo link enviado a ele; `null` sem troca pendente. Até lá, `email`
   * continua sendo o de entrar. Ausente numa API anterior à PP-250.
   */
  pendingEmail?: string | null
  phone?: string | null
  avatarKey?: string | null
  roleId?: string
  role: string | Role
  /** As permissões EFETIVAS da conta: perfil ∪ adicionais em vigor (PP-359). */
  permissions: string[]
  /**
   * Só as adicionais em vigor (não revogadas nem vencidas), PP-359. O perfil
   * NÃO vem à parte aqui: quem precisa dele sem `/profiles` deduz
   * `permissions` − `additionalPermissions`.
   */
  additionalPermissions: string[]
  /**
   * Legado: `UserResponseDto` da API NÃO envia este campo — o parceiro vem em
   * `establishment` (id, nome e cidade). Quem precisa saber se a conta é de
   * parceiro lê `establishment?.id`; este só sobra para respostas antigas e
   * fixtures.
   */
  establishmentId?: string | null
  establishment?: {
    id: string
    name: string
    city?: string
  } | null
  pagana?: boolean
  appAccessEnabled?: boolean
  active: boolean
  /** O administrador exigiu senha nova no próximo login (PP-41). */
  mustChangePassword?: boolean
  /** Até quando vale a senha temporária gerada pelo administrador; null sem uma (PP-42). */
  temporaryPasswordExpiresAt?: string | null
  /**
   * Segundos inteiros restantes até a validade acima, já calculados pelo
   * servidor no instante da resposta (PP-243); null exatamente quando
   * `temporaryPasswordExpiresAt` é null. A tela cronometra localmente a
   * partir deste número em vez de comparar relógios.
   */
  temporaryPasswordExpiresInSeconds?: number | null
  /**
   * PP-247: o e-mail ATUAL foi confirmado pelo link? `false` também sem
   * e-mail. Opcional: uma API anterior à PP-247 não o devolve, e aí a tela
   * não indica nada.
   */
  emailVerified?: boolean
  /** Quando o e-mail atual foi confirmado; `null` sempre que `emailVerified` é `false`. */
  emailVerifiedAt?: string | null
  createdAt: string
  updatedAt: string
  /**
   * Concorrência otimista (PP-240): a versão da conta, devolvida de volta como
   * `version` no `PATCH /users/{id}`. Avança só num PATCH bem-sucedido desta
   * conta — ao contrário de `updatedAt`, uma concessão, um vínculo ou uma
   * troca de senha não a movem. Opcional enquanto a API sem o campo estiver no
   * ar: sem ele, o PATCH sai sem a precondição, como antes.
   */
  version?: number
}

/**
 * `POST /users`. PP-250: `email` é obrigatório e é a credencial; o `login` não
 * é mais mandado (a API o copia do e-mail, e um `login` diferente seria 400
 * `LOGIN_EMAIL_MISMATCH`).
 */
export interface CreateUserInput {
  password: string
  roleId: string
  name?: string | null
  email: string
  phone?: string | null
  establishmentId?: string | null
  pagana?: boolean
  /** Marca a senha acima como temporária já na criação (PP-204). Opcional. */
  temporaryPassword?: boolean
  appAccessEnabled?: boolean
}

/**
 * PP-378 — `POST /users/{id}/conversion`: o destino e o perfil que a conta
 * passa a ter, numa só escrita. `establishmentId: null` converte para GAV.
 */
export interface ConvertUserInput {
  establishmentId: string | null
  roleId: string
  /** Só para parceiro (padrão da API: `true`). */
  appAccessEnabled?: boolean
  version?: number
}

/**
 * `PATCH /users/{id}`. PP-250: sem `login` (só a confirmação de uma troca de
 * e-mail o move; mandá-lo diferente seria 400 `LOGIN_IMMUTABLE`). Um `email`
 * novo NÃO vale na hora: vira `pendingEmail` até o endereço novo confirmar
 * pelo link. Nunca `null` — a credencial não se apaga.
 */
export interface UpdateUserInput {
  appAccessEnabled?: boolean
  password?: string
  roleId?: string
  name?: string | null
  email?: string
  phone?: string | null
  establishmentId?: string | null
  pagana?: boolean
  active?: boolean
  /**
   * PP-250: `true` RETIRA a troca de e-mail pendente — limpa o `pendingEmail`
   * e o link já enviado ao endereço novo deixa de valer. O e-mail atual fica.
   * Mandar o e-mail atual de volta em `email` é um no-op, não um cancelamento.
   */
  cancelPendingEmail?: boolean
  /**
   * Concorrência otimista (PP-240): a `version` lida num `GET` anterior.
   * Ausente pula a checagem no backend. Presente e desatualizada responde
   * 409 `USER_VERSION_CONFLICT`. Nunca `null` (a API responde 400).
   */
  version?: number
}

export interface TemporaryPasswordResponse {
  temporaryPassword: string
  expiresAt: string
  /** Segundos inteiros até `expiresAt`, já calculados pelo servidor (PP-243). */
  expiresInSeconds: number
}

export interface PasswordGeneratorResponse {
  password: string
  /** Mínimo vigente da senha temporária (backend novo; pode faltar). */
  minLength?: number
}

/**
 * A situação de uma concessão, derivada pelo servidor na hora da leitura
 * (PP-288/PP-384). As três particionam as concessões da conta: `REVOKED`
 * vence o vencimento (a revogação é o ato posterior e deliberado), e só
 * `ACTIVE` entra nos tokens.
 */
export type PermissionGrantStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED'

export interface PermissionGrant {
  /** Older API releases omit the grant id and channel metadata. */
  id?: string
  permission: PermissionFlag
  channel?: 'web' | 'app' | 'both'
  effective?: boolean
  expiresAt: string | null
  grantedVia: string | null
  /** Id de quem conferiu a concessão por último (re-conceder move). */
  grantedBy: string | null
  /** Quando a concessão foi conferida pela PRIMEIRA vez (PP-288). */
  createdAt?: string
  /** Derivada pelo servidor; uma API anterior ao PP-288 não manda. */
  status?: PermissionGrantStatus
  /** PP-384: a revogação é lógica — a linha fica, com data e autor. */
  revokedAt?: string | null
  revokedBy?: string | null
  /**
   * PP-362: de onde veio a concessão. `request` traz o id do pedido aprovado
   * (nunca mostrado); `legacy` é uma linha anterior à PP-503, sem origem
   * confiável para exibir.
   */
  origin?: { kind: 'manual' | 'request' | 'legacy'; requestId?: string }
  /** PP-362: nome de quem conferiu por último (ou o login); null se a conta sumiu. */
  grantedByName?: string | null
  /** PP-362: o perfil ATUAL da conta já dá esta permissão; a linha segue até ser revogada. */
  coveredByProfile?: boolean
}
