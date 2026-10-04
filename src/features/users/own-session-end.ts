import type { OwnSessionEndReason } from '../auth/storage/token-store'
import type { UpdateUserInput } from './types/user.types'

/**
 * O `PATCH /users/{id}` sobre a PRÓPRIA conta encerra a sessão de quem o fez?
 * A API sobe o `tokenVersion` (users.service `applyUpdate`) ao mover o
 * estabelecimento, ao retirar `pagana` e ao desativar; desde o PP-180 isso
 * derruba o access token já na próxima requisição, e o refresh token junto.
 * Nome, e-mail e papel não revogam (o papel não leva as permissões: elas vêm
 * dos grants). A senha da própria conta a API recusa (422
 * `CANNOT_RESET_OWN_PASSWORD`) — a tela de edição nem a envia.
 *
 * `changes` é só o que mudou (o PATCH da página manda só isso): um campo
 * presente é um movimento. `null` = a sessão segue.
 */
export function ownPatchSessionEnd(changes: UpdateUserInput): OwnSessionEndReason | null {
  if (changes.active === false) return 'deactivated'
  if (changes.establishmentId !== undefined || changes.pagana === false) return 'access_changed'
  return null
}
