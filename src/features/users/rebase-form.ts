/**
 * Rebase campo a campo de um formulário de usuário sobre uma versão nova da
 * conta vinda do servidor: o campo que o operador não mudou em relação à base
 * anterior passa ao valor novo; o que ele editou fica. Uma regra só para a
 * `UserCreatePage` e a `GavUserPage`.
 *
 * O e-mail compara sem os espaços das pontas, como o PATCH (que manda
 * `email.trim()`): espaço digitado nas pontas não é uma edição a preservar.
 */
export function rebaseForm<T extends object>(current: T, previousBase: T, nextBase: T): T {
  const rebased = { ...current }
  for (const key of Object.keys(nextBase) as (keyof T)[]) {
    if (sameField(key, current[key], previousBase[key])) rebased[key] = nextBase[key]
  }
  return rebased
}

function sameField(key: PropertyKey, current: unknown, base: unknown): boolean {
  if (key === 'email' && typeof current === 'string' && typeof base === 'string') {
    return current.trim() === base.trim()
  }
  return current === base
}
