import type { PermissionGrant } from '../types/user.types'

const ptDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

/**
 * Situação de uma concessão para o painel. O `status` do servidor (PP-288,
 * PP-384) vence: `REVOKED` sempre que houver `revokedAt`, e `EXPIRED`/`ACTIVE`
 * pelo relógio do servidor. O cálculo pelo `expiresAt` com o relógio do
 * navegador só vale para resposta antiga, sem `status`. Antes, uma revogada
 * sem prazo aparecia "Ativa · Sem prazo" e com o botão de remover de novo
 * (review high da release PP-26).
 */
export function getGrantStatus(grant: PermissionGrant): {
  status: 'active' | 'inactive' | 'expired' | 'revoked'
  label: string
  dateText: string
} {
  if (grant.status === 'REVOKED' || grant.revokedAt) {
    return {
      status: 'revoked',
      label: 'Revogada',
      dateText: grant.revokedAt ? `Revogada em ${ptDate(grant.revokedAt)}` : 'Revogada',
    }
  }
  const hasExpireDate = Boolean(grant.expiresAt && !isNaN(new Date(grant.expiresAt).getTime()))
  const isExpired =
    grant.status === 'EXPIRED' ||
    (grant.status === undefined && hasExpireDate && new Date(grant.expiresAt!) <= new Date())

  if (isExpired) {
    return {
      status: 'expired',
      label: 'Expirada',
      dateText: hasExpireDate ? `Expirou em ${ptDate(grant.expiresAt!)}` : 'Expirada',
    }
  }

  if (grant.effective === false) {
    return {
      status: 'inactive',
      label: 'Inativa',
      dateText: 'Fora do escopo do canal',
    }
  }

  if (hasExpireDate) {
    const formatted = new Date(grant.expiresAt!).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    return {
      status: 'active',
      label: 'Ativa',
      dateText: `Válida até ${formatted}`,
    }
  }

  return {
    status: 'active',
    label: 'Ativa',
    dateText: 'Sem prazo de expiração',
  }
}
