import type { PermissionGrant } from './types/user.types'

export function formatGrantDate(value: string | null | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  if (isNaN(date.getTime())) return null
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/**
 * De onde veio a concessão, em texto para a tela (PP-362). Nunca o id do pedido
 * nem o `grantedVia` cru; linha legada (anterior à PP-503) não tem origem
 * confiável e devolve `null`. Uma API anterior, sem `origin`, também.
 *
 * Sem data aqui: `grantedByName` é quem conferiu por ÚLTIMO e `createdAt` é a
 * PRIMEIRA concessão, então juntá-los ("por X em <data>") enganaria depois de
 * uma re-concessão. A data sai à parte, em `firstGrantedText`.
 */
export function grantOriginText(grant: PermissionGrant): string | null {
  switch (grant.origin?.kind) {
    case 'manual': {
      const by = grant.grantedByName?.trim()
      return by ? `Concedida por ${by}` : 'Concedida manualmente'
    }
    case 'request':
      return 'Pedido de concessão aprovado'
    default:
      return null
  }
}

export function firstGrantedText(grant: PermissionGrant): string | null {
  const date = formatGrantDate(grant.createdAt)
  return date ? `Primeira concessão em ${date}` : null
}
