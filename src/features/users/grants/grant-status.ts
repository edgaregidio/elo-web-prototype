import type { PermissionGrant } from '../types/user.types'

export function getGrantStatus(grant: PermissionGrant): {
  status: 'active' | 'inactive' | 'expired'
  label: string
  dateText: string
} {
  const hasExpireDate = Boolean(grant.expiresAt && !isNaN(new Date(grant.expiresAt).getTime()))
  const isExpired = hasExpireDate && new Date(grant.expiresAt!) <= new Date()

  if (isExpired) {
    const formatted = new Date(grant.expiresAt!).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    return {
      status: 'expired',
      label: 'Expirada',
      dateText: `Expirou em ${formatted}`,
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
