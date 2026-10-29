import { ApiError } from '../../lib/api/api-error'
import { namedPermissionLabel } from '../auth/permissions/permission-catalog'
import { named } from '../../lib/named-list'

/**
 * PP-370/PP-504 — as recusas das escritas de permissão adicional, com o texto
 * local do web (a Task 4 do bloco C, dicionário compartilhado, foi descartada).
 * Cada função recebe o erro porque o corpo do 409 traz `permissions`: as
 * permissões que a tela precisa nomear. Só entram aqui códigos que a API emite.
 */

/**
 * Como nomear uma permissão: `usePermissionPresentation().namedLabelOf`,
 * quando há catálogo. `undefined` = nada a nomeia (só sobraria o código).
 */
export type PermissionLabelOf = (name: string) => string | undefined

/**
 * Os rótulos das permissões do corpo do erro: o legado, ou o `description`
 * que o catálogo da API serve para um nome que esta build não conhece. Um nome
 * que nada sabe nomear (o rótulo voltaria cru) fica de fora — a mensagem
 * nunca mostra código.
 */
function flagLabelsOf(error: unknown, labelOf: PermissionLabelOf): string[] {
  if (!(error instanceof ApiError)) return []
  const body = (error.responseBody ?? {}) as { permissions?: unknown }
  return permissionLabelsOf(body.permissions, labelOf)
}

/**
 * Os rótulos de uma lista de permissões vinda de um corpo de erro (qualquer
 * coisa que não seja lista vira vazio). Também usado pelo editor de perfil.
 */
export function permissionLabelsOf(list: unknown, labelOf: PermissionLabelOf): string[] {
  if (!Array.isArray(list)) return []
  return list
    .filter((flag): flag is string => typeof flag === 'string' && flag !== '')
    .map((flag) => labelOf(flag))
    .filter((label): label is string => Boolean(label))
}

const defaultLabelOf: PermissionLabelOf = (name) => namedPermissionLabel(name)

/** `POST /users/{id}/grants`: 409 cobertas/pré-requisito e 403 de parceiro. */
export function additionalGrantErrorMessages(
  error: unknown,
  labelOf: PermissionLabelOf = defaultLabelOf,
) {
  const labels = flagLabelsOf(error, labelOf)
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

/**
 * Aprovar um pedido (`POST /grant-requests/{id}/approve`, que concede pela
 * mesma escrita): as mesmas recusas, mas o aprovador não tem seleção para
 * mudar — o caminho é recusar o pedido e, se ainda fizer sentido, pedir outro.
 */
export function grantRequestApprovalErrorMessages(
  error: unknown,
  labelOf: PermissionLabelOf = defaultLabelOf,
) {
  const labels = flagLabelsOf(error, labelOf)
  return {
    PERMISSION_COVERED_BY_PROFILE:
      labels.length > 0
        ? `O perfil do usuário passou a conceder: ${named(labels)}. Recuse este pedido; o que faltar pode ser pedido de novo.`
        : 'O perfil do usuário passou a conceder alguma das permissões pedidas. Recuse este pedido; o que faltar pode ser pedido de novo.',
    PERMISSION_PREREQUISITE_MISSING:
      labels.length > 0
        ? `O usuário não tem mais um pré-requisito do pedido: ${named(labels)}. Recuse este pedido e peça um novo que inclua o pré-requisito.`
        : 'O usuário não tem mais um pré-requisito do pedido. Recuse este pedido e peça um novo que inclua a permissão exigida.',
    PARTNER_PERMISSIONS_FIXED:
      'O usuário passou a ser de parceiro e não recebe permissões adicionais. Recuse este pedido.',
  } as const
}

/** `DELETE /users/{id}/grants/{permission}`: 409 quando outra ativa depende dela. */
export function revokeGrantErrorMessages(
  error: unknown,
  labelOf: PermissionLabelOf = defaultLabelOf,
) {
  const labels = flagLabelsOf(error, labelOf)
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
export function profileSwitchErrorMessages(
  error: unknown,
  labelOf: PermissionLabelOf = defaultLabelOf,
) {
  const labels = flagLabelsOf(error, labelOf)
  return {
    PERMISSION_REQUIRED_BY_GRANTED:
      labels.length > 0
        ? `Não foi possível trocar o perfil: as permissões adicionais ${named(labels)} perderiam o pré-requisito que o perfil atual dá. Nada foi alterado. Revogue essas permissões adicionais antes de trocar.`
        : 'Não foi possível trocar o perfil: alguma permissão adicional perderia o pré-requisito que o perfil atual dá. Nada foi alterado. Revogue as permissões adicionais afetadas antes de trocar.',
  } as const
}
