import { passwordLength } from '../../lib/password-length'
import { PASSWORD_MIN_LENGTH } from '../../features/auth/password-rules'
import { temporaryPasswordTooShortMessage } from '../../features/users/temporary-password'
import type { User as AuthUser } from '../../features/auth/types/auth.types'

/**
 * A regra da senha da criação, num lugar só (submit, borda vermelha e
 * gerador): tamanho por `passwordLength`, como o voucher-api conta; a senha vai literal (sem
 * trim), então espaço ou quebra de linha nas pontas é recusado em vez de
 * aparado em silêncio. `null` = senha aceitável.
 */
export function createPasswordError(
  password: string,
  temporary: boolean,
  temporaryMinLength: number,
): string | null {
  const length = passwordLength(password)
  if (length < PASSWORD_MIN_LENGTH) {
    return `Informe uma senha válida com no mínimo ${PASSWORD_MIN_LENGTH} caracteres.`
  }
  if (/^\s|\s$/.test(password)) return 'A senha não pode começar nem terminar com espaço.'
  if (temporary && length < temporaryMinLength) {
    return temporaryPasswordTooShortMessage(temporaryMinLength)
  }
  return null
}

/** Estabelecimento do operador logado (as duas formas do perfil). */
export function operatorEstablishmentId(user: AuthUser | null | undefined): string | null {
  return user?.establishment?.id ?? user?.establishmentId ?? null
}

// As abas desta casca são sufixos fixos e conhecidos do próprio pathname
// (`/senha` aqui; Tarefas 6-8 acrescentam os seus). `UserFormRoute`
// (`routes.tsx`) usa a mesma lista para a `key` de remontagem — duplicado de
// propósito (são dois módulos sem uma dependência natural entre si), mas
// documentado nos dois lados: uma aba nova entra nos DOIS lugares.
const TAB_SUFFIXES = ['/senha', '/permissoes', '/concessoes', '/historico']

/**
 * O pathname sem o sufixo de aba, se houver um — a base estável da página.
 * Exportado para `routes.tsx` (`UserFormRoute`): a `key` que remonta a
 * página por contexto usa a MESMA base, senão trocar de aba durante a
 * criação remontaria `UserPage` do zero (ver o comentário lá).
 */
export function stripTabSuffix(pathname: string): string {
  const suffix = TAB_SUFFIXES.find((candidate) => pathname.endsWith(candidate))
  return (suffix ? pathname.slice(0, pathname.length - suffix.length) : pathname).replace(
    /\/$/,
    '',
  )
}
