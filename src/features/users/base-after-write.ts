import type { UserAccountFields } from './account-of'
import type { UpdateUserInput } from './types/user.types'

/** Campo do corpo do PATCH → campo do formulário que o produziu. */
const FORM_FIELD_OF_BODY = {
  name: 'name',
  email: 'email',
  phone: 'phone',
  appAccessEnabled: 'appAccessEnabled',
  roleId: 'roleId',
  establishmentId: 'partnerId',
  pagana: 'isPagana',
  active: 'isActive',
} as const satisfies Partial<Record<keyof UpdateUserInput, keyof UserAccountFields>>

/**
 * A base do rebase da resposta de um PATCH bem-sucedido, nas duas páginas de
 * usuário: nos campos que ENTRARAM no corpo (`changes`), o valor que a tela
 * mostrava no envio (`sent`); nos outros, a base anterior (`previous`).
 *
 * Assim, `rebaseForm(atual, base, servidor)` leva ao valor do servidor o
 * campo enviado que a tela ainda mostra como enviado — inclusive quando o
 * servidor o normaliza (caixa do e-mail, por exemplo), e o próximo salvar não
 * o reenvia —, mantém o que foi digitado durante o PATCH, e não limpa um
 * campo que ficou fora do corpo (o telefone, quando a API o omite).
 */
export function baseAfterWrite<T extends Partial<UserAccountFields>>(
  previous: T,
  sent: T,
  changes: UpdateUserInput,
): T {
  const base = { ...previous }
  for (const key of Object.keys(changes)) {
    const field = FORM_FIELD_OF_BODY[key as keyof typeof FORM_FIELD_OF_BODY] as keyof T | undefined
    if (field !== undefined && field in sent) base[field] = sent[field]
  }
  return base
}
