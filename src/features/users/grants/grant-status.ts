import type { PermissionGrant } from '../types/user.types'
import { grantStatusOf } from '../user-grants'
import { formatDate } from '../../../lib/format'

/**
 * Situação de uma concessão para o painel, sobre `grantStatusOf` (a mesma
 * regra do resto das telas de usuário: o `status` do servidor, PP-288/PP-384,
 * e só na falta dele `revokedAt` e o prazo). Uma revogada sem prazo aparecia
 * "Ativa · Sem prazo" e com o botão de remover (review high da release PP-26).
 *
 * O relógio só endurece: uma resposta em cache que disse `ACTIVE` vira
 * "Expirada" quando o `expiresAt` passa com a aba aberta, nunca o contrário.
 */
export function getGrantStatus(
  grant: PermissionGrant,
  now = new Date(),
): {
  status: 'active' | 'inactive' | 'expired' | 'revoked'
  label: string
  dateText: string
} {
  const expiresAt = grant.expiresAt ? new Date(grant.expiresAt) : null
  const hasExpireDate = expiresAt !== null && !isNaN(expiresAt.getTime())
  let server = grantStatusOf(grant, now)
  if (server === 'ACTIVE' && hasExpireDate && expiresAt! <= now) server = 'EXPIRED'

  if (server === 'REVOKED') {
    return {
      status: 'revoked',
      label: 'Revogada',
      dateText: grant.revokedAt ? `Revogada em ${formatDate(grant.revokedAt)}` : 'Revogada',
    }
  }

  if (server === 'EXPIRED') {
    return {
      status: 'expired',
      label: 'Expirada',
      dateText: hasExpireDate ? `Expirou em ${formatDate(grant.expiresAt)}` : 'Expirada',
    }
  }

  if (grant.effective === false) {
    return {
      status: 'inactive',
      label: 'Inativa',
      dateText: 'Fora do escopo do canal',
    }
  }

  return {
    status: 'active',
    label: 'Ativa',
    dateText: hasExpireDate
      ? `Válida até ${formatDate(grant.expiresAt)}`
      : 'Sem prazo de expiração',
  }
}
