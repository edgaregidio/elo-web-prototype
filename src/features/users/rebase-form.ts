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
  pendingEmail?: PendingEmailChange,
): boolean {
  const fieldCollides = (Object.keys(nextBase) as (keyof T)[]).some(
    (key) =>
      !sameField(key, current[key], previousBase[key]) &&
      !sameField(key, previousBase[key], nextBase[key]),
  )
  return fieldCollides || pendingEmailCollides(current, previousBase, pendingEmail)
}

/**
 * PP-250: a troca de e-mail pendente da conta na base anterior e na versão
 * nova do servidor. Não é campo do formulário — o PATCH que só pede a troca
 * nem muda o `email` da resposta, só o `pendingEmail` (e a `version`).
 */
export interface PendingEmailChange {
  previous: string | null | undefined
  next: string | null | undefined
}

/**
 * O e-mail foi editado aqui e, desde a base, o servidor ganhou OUTRA troca
 * pendente (outro administrador pediu um endereço): é colisão, senão o
 * próximo salvamento substituiria em silêncio o pedido dele. Não é colisão
 * quando a troca nova é para o MESMO endereço digitado aqui (ex.: um PATCH
 * deste formulário cuja resposta se perdeu, mas que o servidor aplicou): não
 * há pedido de outro a sobrescrever.
 */
function pendingEmailCollides(
  current: object,
  previousBase: object,
  pendingEmail: PendingEmailChange | undefined,
): boolean {
  if (!pendingEmail || !('email' in current) || !('email' in previousBase)) return false
  const emailEdited = !sameField('email', current.email, previousBase.email)
  const pendingChanged =
    (pendingEmail.previous?.trim() || null) !== (pendingEmail.next?.trim() || null)
  if (!emailEdited || !pendingChanged) return false
  const typed = typeof current.email === 'string' ? current.email.trim().toLowerCase() : ''
  const nextPending = pendingEmail.next?.trim().toLowerCase() ?? ''
  return nextPending === '' || nextPending !== typed
}

function sameField(key: PropertyKey, current: unknown, base: unknown): boolean {
  if (key === 'email' && typeof current === 'string' && typeof base === 'string') {
    return current.trim() === base.trim()
  }
  return current === base
}
