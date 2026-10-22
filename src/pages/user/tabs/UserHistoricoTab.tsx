import { useOutletContext } from 'react-router-dom'
import { UserGrantsPanel } from '../../../features/users/grants/UserGrantsPanel'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Histórico de concessões" (PP-287): o MESMO `UserGrantsPanel` (Tarefa 3)
 * da aba Concessões (Tarefa 7), só que com `variant: 'history'` — lista
 * completa (ativas+inativas+expiradas), sem formulários de conceder nem botão
 * de revogar. `applyProfile`/`permissionOptions`/`allowIndividualGrant` são
 * ignorados pelo componente nesta variante (ver Tarefa 3 e a revisão final
 * do PP-287): valores vazios/`false` são corretos e não justificam um
 * terceiro formato de prop só para isto.
 */
export function UserHistoricoTab() {
  const { userQuery, isEditingSelf } = useOutletContext<UserOutletContext>()
  const { isPagana } = usePermission()
  if (!userQuery.data) return <p role="status">Carregando usuário...</p>
  return (
    <UserGrantsPanel
      userId={userQuery.data.id}
      isEditingSelf={isEditingSelf}
      isPagana={isPagana}
      variant="history"
      applyProfile={{ mode: 'currentRole', roleId: '' }}
      permissionOptions={[]}
      allowIndividualGrant={false}
    />
  )
}
