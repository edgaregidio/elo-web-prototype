/**
 * Os dois ids são o mesmo usuário? Sem diferença de caixa, como a API
 * (`sameId`): o `ParseUUIDPipe` aceita um uuid em maiúsculas e o Postgres o
 * resolve para a mesma linha, enquanto o `sub` do token vem em minúsculas —
 * `/users/<ID-EM-MAIÚSCULAS>/edit` continua sendo a própria conta.
 */
export function sameUserId(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  return a.toLowerCase() === b.toLowerCase()
}
