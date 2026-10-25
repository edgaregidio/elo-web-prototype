import { ApiError } from '../../lib/api/api-error'
import { PERMISSION_FLAGS, type PermissionFlag } from '../auth/permissions/permissions.catalog'
import { PERMISSION_PRESENTATION } from '../profiles/permission-presentation'

/**
 * PP-370/PP-504 — as recusas das escritas de permissão adicional, com o texto
 * local do web (a Task 4 do bloco C, dicionário compartilhado, foi descartada).
 * Cada função recebe o erro porque o corpo do 409 traz `permissions`: as
 * permissões que a tela precisa nomear. Só entram aqui códigos que a API emite.
 */

const KNOWN = new Set<string>(PERMISSION_FLAGS)
const MAX_NAMED = 5

/** Os rótulos das permissões do corpo do erro; flag que o web não conhece é ignorada. */
function flagLabelsOf(error: unknown): string[] {
  if (!(error instanceof ApiError)) return []
  const body = (error.responseBody ?? {}) as { permissions?: unknown }
  if (!Array.isArray(body.permissions)) return []
  return body.permissions
    .filter((flag): flag is PermissionFlag => typeof flag === 'string' && KNOWN.has(flag))
    .map((flag) => PERMISSION_PRESENTATION[flag]?.label)
    .filter((label): label is string => Boolean(label))
}

/** Os primeiros nomes e "e mais N": a mesma regra em toda recusa que nomeia. */
export function named(labels: string[]): string {
  const shown = labels.slice(0, MAX_NAMED).join(', ')
  const rest = labels.length - MAX_NAMED
  return rest > 0 ? `${shown} e mais ${rest}` : shown
}

/** `POST /users/{id}/grants`: 409 cobertas/pré-requisito e 403 de parceiro. */
export function additionalGrantErrorMessages(error: unknown) {
  const labels = flagLabelsOf(error)
  return {
    PERMISSION_COVERED_BY_PROFILE:
      labels.length > 0
        ? `O perfil do usuário já concede: ${named(labels)}. Tire essas permissões da seleção e tente de novo.`
        : 'O perfil do usuário já concede alguma das permissões escolhidas. A permissão adicional só inclui o que o perfil não dá.',
    PERMISSION_PREREQUISITE_MISSING:
      labels.length > 0
        ? `Esta permissão exige também: ${named(labels)}. Marque-as junto e tente de novo.`
        : 'Uma das permissões escolhidas exige outra que o usuário ainda não tem. Marque a permissão exigida.',
    PARTNER_PERMISSIONS_FIXED:
      'Usuários de parceiro seguem o perfil e não recebem permissões adicionais.',
  } as const
}

/** `DELETE /users/{id}/grants/{permission}`: 409 quando outra ativa depende dela. */
export function revokeGrantErrorMessages(error: unknown) {
  const labels = flagLabelsOf(error)
  return {
    PERMISSION_REQUIRED_BY_GRANTED:
      labels.length > 0
        ? `Esta permissão é pré-requisito de: ${named(labels)}. Revogue essas primeiro.`
        : 'Esta permissão é pré-requisito de outra concessão ativa. Revogue aquela primeiro.',
  } as const
}

/**
 * `PATCH /users/{id}` com `roleId`: trocar o perfil deixaria adicionais ativas
 * sem o pré-requisito. A API recusa e não grava nada.
 */
export function profileSwitchErrorMessages(error: unknown) {
  const labels = flagLabelsOf(error)
  return {
    PERMISSION_REQUIRED_BY_GRANTED:
      labels.length > 0
        ? `Não foi possível trocar o perfil: as permissões adicionais ${named(labels)} perderiam o pré-requisito que o perfil atual dá. Nada foi alterado. Revogue essas permissões adicionais antes de trocar.`
        : 'Não foi possível trocar o perfil: alguma permissão adicional perderia o pré-requisito que o perfil atual dá. Nada foi alterado. Revogue as permissões adicionais afetadas antes de trocar.',
  } as const
}
