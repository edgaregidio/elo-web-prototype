import { sameEmail } from '../../lib/email'

/**
 * Rebase campo a campo de um formulário de usuário sobre uma versão nova da
 * conta vinda do servidor: o campo que o operador não mudou em relação à base
 * anterior passa ao valor novo; o que ele editou fica. Uma regra só para a
 * `UserCreatePage` e a `GavUserPage`.
 *
 * O e-mail compara sem os espaços das pontas, como o PATCH (que manda
 * `email.trim()`): espaço digitado nas pontas não é uma edição a preservar.
 */
export function rebaseForm<T extends object>(
  current: T,
  previousBase: T,
  nextBase: T,
  pendingState: PendingEmailState = 'none',
): T {
  const rebased = { ...current }
  for (const key of Object.keys(nextBase) as (keyof T)[]) {
    if (sameField(key, current[key], previousBase[key])) rebased[key] = nextBase[key]
  }
  // PP-250: a troca pendente nova É o endereço digitado aqui (um PATCH deste
  // formulário cuja resposta se perdeu, mas que o servidor aplicou): o pedido
  // foi feito. O campo volta ao e-mail atual do servidor, como depois de um
  // PATCH com resposta (`baseAfterWrite`) — senão o próximo "Salvar"
  // reenviaria o endereço e o pedido novo invalidaria o link já enviado.
  if (pendingState === 'applied' && 'email' in nextBase) {
    ;(rebased as { email: unknown }).email = nextBase.email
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
 *
 * `pendingState`: o `pendingEmailState` desta hidratação, calculado UMA vez
 * por quem chama e passado também ao `rebaseForm`.
 */
export function collidesWithServer<T extends object>(
  current: T,
  previousBase: T,
  nextBase: T,
  pendingState: PendingEmailState = 'none',
): boolean {
  const fieldCollides = (Object.keys(nextBase) as (keyof T)[]).some(
    (key) =>
      !sameField(key, current[key], previousBase[key]) &&
      !sameField(key, previousBase[key], nextBase[key]),
  )
  // PP-250: o e-mail foi editado aqui e, desde a base, o servidor ganhou OUTRA
  // troca pendente (ver `pendingEmailState`).
  return fieldCollides || pendingState === 'collides'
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

export type PendingEmailState = 'collides' | 'applied' | 'none'

/**
 * Como a troca pendente da versão nova se relaciona com o e-mail digitado:
 * `'collides'` — outra troca (ou a retirada dela) desde a base, com o campo
 * editado aqui: o próximo salvamento substituiria em silêncio o pedido do
 * outro administrador; `'applied'` — a troca nova é para o MESMO endereço
 * digitado (ex.: um PATCH deste formulário cuja resposta se perdeu, mas que o
 * servidor aplicou): não há pedido de outro a sobrescrever; `'none'` — nada a
 * fazer.
 */
export function pendingEmailState(
  current: object,
  previousBase: object,
  pendingEmail: PendingEmailChange | undefined,
): PendingEmailState {
  if (!pendingEmail || !('email' in current) || !('email' in previousBase)) return 'none'
  const emailEdited = !sameField('email', current.email, previousBase.email)
  const pendingChanged =
    (pendingEmail.previous?.trim() || null) !== (pendingEmail.next?.trim() || null)
  if (!emailEdited || !pendingChanged) return 'none'
  const typed = typeof current.email === 'string' ? current.email : null
  if (sameEmail(pendingEmail.next, typed)) return 'applied'
  return 'collides'
}

function sameField(key: PropertyKey, current: unknown, base: unknown): boolean {
  if (key === 'email' && typeof current === 'string' && typeof base === 'string') {
    return current.trim() === base.trim()
  }
  return current === base
}
