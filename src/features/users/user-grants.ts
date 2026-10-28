import type { PermissionGrant, PermissionGrantStatus } from './types/user.types'

/** Concessões por página na aba do usuário. */
export const GRANTS_PAGE_SIZE = 20

/** Tamanhos de página oferecidos na aba (o `PaginationControl` usa os mesmos por padrão). */
export const GRANTS_PAGE_SIZES = [10, 20, 50] as const

/** Valores do filtro de situação na URL; `ALL` = todas (sem `status` na consulta). */
export const GRANTS_STATUS_FILTERS = ['ACTIVE', 'EXPIRED', 'REVOKED', 'ALL'] as const
export type GrantsStatusFilter = (typeof GRANTS_STATUS_FILTERS)[number]

/** A chave-raiz das leituras de concessões da conta (todas as páginas e filtros). */
export function userGrantsKey(userId: string) {
  return ['users', userId, 'grants'] as const
}

/**
 * A situação vem do servidor (PP-288); uma API anterior não manda `status`,
 * e aí ela é derivada do mesmo jeito que o servidor deriva: revogada vence
 * vencida, e vencer no instante exato já é vencida.
 */
export function grantStatusOf(grant: PermissionGrant, now = new Date()): PermissionGrantStatus {
  if (grant.status) return grant.status
  if (grant.revokedAt) return 'REVOKED'
  if (grant.expiresAt) {
    const expiresAt = new Date(grant.expiresAt)
    if (!isNaN(expiresAt.getTime()) && expiresAt <= now) return 'EXPIRED'
  }
  return 'ACTIVE'
}

/**
 * `YYYY-MM-DD` (o valor do `<input type="date">`) para o início daquele dia no
 * fuso de quem usa a tela, em ISO. `createdTo` é EXCLUSIVO na API, então o
 * "até" de um dia vira o início do dia SEGUINTE — o dia escolhido entra
 * inteiro.
 */
export function dayStartIso(day: string, plusDays = 0): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return undefined
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + plusDays)
  return isNaN(date.getTime()) ? undefined : date.toISOString()
}
