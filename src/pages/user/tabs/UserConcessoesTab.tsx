import { useOutletContext } from 'react-router-dom'
import { UserGrantsPanel } from '../../../features/users/grants/UserGrantsPanel'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Concessões" (PP-287): o `UserGrantsPanel` (Tarefa 3), extraído da
 * GavUserPage, aplicado aqui com `applyProfile: { mode: 'currentRole' }` —
 * conta de parceiro só reaplica o PRÓPRIO perfil salvo, nunca escolhe outro
 * (isso é o Plano B/GAV, fora desta tarefa).
 *
 * Revisão final (PP-287): a spec original só dava a esta conta "aplicar
 * perfil salvo" + a lista — nunca "conceder permissão avulsa" (exclusiva do
 * GAV/Plano B). A Tarefa 7 tinha ido além do escopo e ligado o cartão de
 * avulsa aqui também; revertido com `allowIndividualGrant={false}`. Sem o
 * cartão, o catálogo de permissões (`usePermissionsCatalog`) que só
 * alimentava aquele `<select>` também saiu — `permissionOptions` fica vazio,
 * nunca lido pelo `UserGrantsPanel` com a flag desligada.
 */
export function UserConcessoesTab() {
  const { userQuery, isEditingSelf, savedRoleId } = useOutletContext<UserOutletContext>()
  const { isPagana } = usePermission()

  if (!userQuery.data || !savedRoleId) return <p role="status">Carregando usuário...</p>

  return (
    <UserGrantsPanel
      userId={userQuery.data.id}
      isEditingSelf={isEditingSelf}
      isPagana={isPagana}
      variant="manage"
      applyProfile={{ mode: 'currentRole', roleId: savedRoleId }}
      permissionOptions={[]}
      allowIndividualGrant={false}
    />
  )
}
