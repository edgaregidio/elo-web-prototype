import { useOutletContext } from 'react-router-dom'
import { UserGrantsPanel } from '../../../features/users/grants/UserGrantsPanel'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Concessões" (PP-287): o `UserGrantsPanel` (Tarefa 3), extraído da
 * GavUserPage — a lista das concessões em vigor e a revogação. O cartão
 * "Aplicar o perfil salvo" saiu na sincronização com a main (T27): desde o
 * PP-367 o perfil governa o usuário e a rota de aplicar perfil responde 410.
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
  const { userQuery, isEditingSelf } = useOutletContext<UserOutletContext>()
  const { isPagana } = usePermission()

  if (!userQuery.data) return <p role="status">Carregando usuário...</p>

  return (
    <UserGrantsPanel
      userId={userQuery.data.id}
      isEditingSelf={isEditingSelf}
      isPagana={isPagana}
      variant="manage"
      permissionOptions={[]}
      allowIndividualGrant={false}
    />
  )
}
