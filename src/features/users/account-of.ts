import type { User } from './types/user.types'

/** Os campos de um formulário de usuário que vêm da conta no servidor. */
export interface UserAccountFields {
  partnerId: string
  name: string
  email: string
  phone: string
  appAccessEnabled: boolean
  roleId: string
  isPagana: boolean
  isActive: boolean
}

/** Campos que uma versão da API pode omitir da conta. */
type OmittableFields = Partial<Pick<UserAccountFields, 'phone' | 'appAccessEnabled'>>

/**
 * A conta do servidor como um formulário de usuário a mostra; a mesma forma
 * serve de base do PATCH e do rebase (`rebaseForm`). Usado pela
 * `UserCreatePage` e pela `GavUserPage`.
 *
 * `roleId` é o perfil já resolvido (`resolveRoleId`). Um campo que a API omite
 * (`undefined`, não `null`) não diz nada sobre o valor: vale o de `omitted`,
 * a base atual num rebase. Sem base (primeira carga), vale o vazio do
 * formulário de criação.
 */
export function accountOf(
  user: User,
  roleId: string,
  omitted?: OmittableFields | null,
): UserAccountFields {
  return {
    partnerId: user.establishment?.id ?? user.establishmentId ?? '',
    name: user.name ?? user.login,
    email: user.email ?? '',
    phone: user.phone === undefined ? (omitted?.phone ?? '') : (user.phone ?? ''),
    appAccessEnabled: user.appAccessEnabled ?? omitted?.appAccessEnabled ?? true,
    roleId,
    isPagana: Boolean(user.pagana),
    isActive: user.active,
  }
}
