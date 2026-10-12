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

/**
 * Concorrência otimista (PP-240): uma versão nova do servidor COLIDE com o
 * formulário quando algum campo foi editado aqui (difere da base anterior) e
 * também mudou no servidor desde essa base. Nesse caso o rebase mantém a
 * edição local, e a tela não pode avançar a `version` do PATCH: o próximo
 * salvamento precisa ser recusado (409) em vez de sobrescrever em silêncio o
 * que o outro administrador salvou.
 */
export function collidesWithServer<T extends object>(
  current: T,
  previousBase: T,
  nextBase: T,
): boolean {
  return (Object.keys(nextBase) as (keyof T)[]).some(
    (key) =>
      !sameField(key, current[key], previousBase[key]) &&
      !sameField(key, previousBase[key], nextBase[key]),
  )
}

function sameField(key: PropertyKey, current: unknown, base: unknown): boolean {
  if (key === 'email' && typeof current === 'string' && typeof base === 'string') {
    return current.trim() === base.trim()
  }
  return current === base
}
