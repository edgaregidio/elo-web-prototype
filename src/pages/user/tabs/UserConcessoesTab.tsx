import { useOutletContext } from 'react-router-dom'
import { UserGrantsPanel } from '../../../features/users/grants/UserGrantsPanel'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import { usePermissionsCatalog } from '../../../features/auth/hooks/use-permissions-catalog'
import { PERMISSION_PRESENTATION } from '../../../features/profiles/permission-presentation'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Concessões" (PP-287): o `UserGrantsPanel` (Tarefa 3), extraído da
 * GavUserPage, aplicado aqui com `applyProfile: { mode: 'currentRole' }` —
 * conta de parceiro só reaplica o PRÓPRIO perfil salvo, nunca escolhe outro
 * (isso é o Plano B/GAV, fora desta tarefa). O catálogo de permissões
 * (`usePermissionsCatalog`) vem filtrado a `scope !== 'gav'`: a API devolve
 * `RemotePermissionDefinition.scope: 'gav' | 'partner'`
 * (`permission-requirement.ts`) — uma flag `gav` nunca deveria aparecer como
 * opção de "conceder permissão avulsa" aqui, mesmo que o backend já recuse a
 * concessão de qualquer forma com 403.
 */
export function UserConcessoesTab() {
  const { userQuery, isEditingSelf, savedRoleId } = useOutletContext<UserOutletContext>()
  const { isPagana } = usePermission()
  const permissionsCatalog = usePermissionsCatalog(Boolean(userQuery.data))
  const permissionOptions = (permissionsCatalog.data ?? [])
    .filter((permission) => permission.scope !== 'gav')
    .map((permission) => ({
      name: permission.name,
      label: PERMISSION_PRESENTATION[permission.name]?.label ?? permission.name,
    }))

  if (!userQuery.data || !savedRoleId) return <p role="status">Carregando usuário...</p>

  return (
    <UserGrantsPanel
      userId={userQuery.data.id}
      isEditingSelf={isEditingSelf}
      isPagana={isPagana}
      variant="manage"
      applyProfile={{ mode: 'currentRole', roleId: savedRoleId }}
      permissionOptions={permissionOptions}
    />
  )
}
