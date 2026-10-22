import type { PermissionFlag } from '../auth/permissions/permissions.catalog'

/**
 * Permissões que só um superadmin Pagana concede (a API recusa os demais com
 * 403 `SUPERADMIN_REQUIRED`). Espelha `SUPERADMIN_RESERVED_FLAGS` da API, que
 * `GET /permissions` não expõe: a lista só serve para o formulário não oferecer
 * o que já se sabe que será recusado. A decisão final é sempre da API.
 *
 * Fonte para sincronizar À MÃO: `SUPERADMIN_RESERVED_FLAGS` em
 * `apps/voucher-api/src/access/permissions.catalog.ts` (pagana-catalog-apps).
 * `grant-rules.test.ts` fixa as cinco para que mudar a lista seja consciente.
 */
export const SUPERADMIN_RESERVED_FLAGS: readonly PermissionFlag[] = [
  'canConfigureCompanySync',
  'canManageCompanyMembers',
  'canManageGlobalSyncConfig',
  'canApproveGrantRequests',
  'canReplayTseRecords',
]

export function isReservedForSuperadmin(flag: PermissionFlag): boolean {
  return SUPERADMIN_RESERVED_FLAGS.includes(flag)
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
