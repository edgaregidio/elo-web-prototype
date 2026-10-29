import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

/**
 * Permissões que só um superadmin Pagana concede (a API recusa os demais com
 * 403 `SUPERADMIN_REQUIRED`). Espelha `SUPERADMIN_RESERVED_FLAGS` da API, que
 * `GET /permissions` não expõe: a lista só serve para o formulário não oferecer
 * o que já se sabe que será recusado. A decisão final é sempre da API.
 *
 * Fonte para sincronizar À MÃO: `SUPERADMIN_RESERVED_FLAGS` em
 * `apps/voucher-api/src/access/permissions.catalog.ts` (pagana-catalog-apps).
 * Cópia aceita de propósito (revisão do PR #172): `grant-rules.test.ts` só
 * CONGELA esta cópia — mudar a lista aqui exige mudar o teste —, mas não
 * compara com a API e não detecta divergência. Se a API mudar a lista, o
 * pior caso é o formulário oferecer algo que ela recusa (403) ou travar algo
 * que ela aceitaria; a recusa final continua sendo dela.
 */
export const SUPERADMIN_RESERVED_FLAGS: readonly PermissionFlag[] = [
  'canConfigureCompanySync',
  'canManageCompanyMembers',
  'canManageGlobalSyncConfig',
  'canApproveGrantRequests',
  'canReplayTseRecords',
  'canViewTenantWideStatements',
]

export function isReservedForSuperadmin(flag: PermissionFlag): boolean {
  return SUPERADMIN_RESERVED_FLAGS.includes(flag)
}

/**
 * Permissões concedidas só conta a conta, nunca por perfil: a API recusa com
 * 400 o perfil que as acrescenta. Espelha `TENANT_WIDE_STATEMENT_FLAGS` em
 * `apps/voucher-api/src/access/permissions.catalog.ts` (PP-759), à mão, pelo
 * mesmo motivo do espelho acima: `GET /permissions` não diz isso.
 */
export const ACCOUNT_ONLY_FLAGS: readonly PermissionFlag[] = ['canViewTenantWideStatements']

export function isAccountOnly(flag: PermissionFlag): boolean {
  return ACCOUNT_ONLY_FLAGS.includes(flag)
}

/**
 * Os pré-requisitos que faltam para `selected` valer (PP-170): o que cada uma
 * exige e o usuário ainda não tem, nem no perfil nem como adicional ativa, nem
 * já escolhido. O catálogo da API já traz `requires` fechado sob transitividade.
 * Devolve `flag exigida -> quem a exige` (a primeira que a pediu).
 */
export function missingPrerequisites(
  selected: readonly PermissionFlag[],
  held: ReadonlySet<PermissionFlag>,
  requiresOf: (flag: PermissionFlag) => readonly PermissionFlag[],
): Map<PermissionFlag, PermissionFlag> {
  const missing = new Map<PermissionFlag, PermissionFlag>()
  for (const flag of selected) {
    for (const required of requiresOf(flag)) {
      if (!held.has(required) && !selected.includes(required) && !missing.has(required)) {
        missing.set(required, flag)
      }
    }
  }
  return missing
}
