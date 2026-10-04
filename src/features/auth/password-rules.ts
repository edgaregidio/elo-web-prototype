import { AUTH_ERROR_CODES, ApiError } from '../../lib/api/api-error'

export const PASSWORD_MIN_LENGTH = 8

export const PASSWORD_MESSAGES = {
  tooShort: `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  tooLong: (max: number) => `A senha pode ter no máximo ${max} caracteres.`,
  mismatch: 'As senhas não conferem.',
  unchanged: 'A nova senha precisa ser diferente da atual.',
  currentInvalid: 'Senha atual incorreta.',
  currentRequired: 'Informe a senha atual.',
  currentChangedSinceLogin:
    'A senha usada no login não vale mais. Entre novamente com a senha atual.',
  restrictedExpired: 'Sua sessão para trocar a senha expirou. Entre novamente.',
  temporaryExpired: 'Sua senha temporária expirou. Peça uma nova ao administrador.',
  sessionExpired: 'Sua sessão expirou. Entre novamente.',
  changedSignInAgain: 'Sua senha foi alterada. Entre novamente com a nova senha.',
  otherAccountSignedIn: 'Outra conta entrou neste navegador. Entre novamente.',
  sessionUnconfirmed:
    'Não foi possível confirmar sua sessão agora. Tente novamente em instantes ou entre de novo.',
  alreadyChanged: 'Sua senha já foi alterada, mas não foi possível entrar. Entre com a nova senha.',
} as const

/**
 * A API ACEITOU a troca obrigatória, mas a sessão devolvida não subiu. A senha
 * antiga não vale mais: quem recebe isto manda ao login com
 * `PASSWORD_MESSAGES.alreadyChanged`, nunca com "sessão expirada".
 */
export class PasswordAlreadyChangedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super(PASSWORD_MESSAGES.alreadyChanged, options)
    this.name = 'PasswordAlreadyChangedError'
  }
}

/**
 * A troca voluntária foi ACEITA pela API, mas outra sessão entrou nesta aba
 * enquanto ela voava (novo login, outra conta em outra aba): o par devolvido
 * não é gravado. Quem recebe avisa que a senha mudou e que é preciso entrar
 * de novo.
 */
export class PasswordChangedElsewhereError extends Error {
  constructor() {
    super(PASSWORD_MESSAGES.changedSignInAgain)
    this.name = 'PasswordChangedElsewhereError'
  }
}

/**
 * A sessão acabou durante uma troca voluntária: refresh recusado (com ou sem
 * `code`), 401 de sessão mesmo depois de renovar, ou "Sair" com a troca em
 * voo. O provider já encerrou a sessão e, se era o caso, deixou o aviso no
 * login — a tela não tem nada a inspecionar.
 */
export class SessionEndedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super(PASSWORD_MESSAGES.sessionExpired, options)
    this.name = 'SessionEndedError'
  }
}

/**
 * Recusa de validação da API (400/422 SEM `code` de domínio — o
 * ValidationPipe do Nest) que a checagem local não previu: a mensagem do
 * servidor vai para o campo, em vez de um toast genérico que a descarta.
 */
export function apiValidationMessage(error: unknown): string | null {
  if (
    error instanceof ApiError &&
    (error.status === 400 || error.status === 422) &&
    !error.code &&
    error.serverMessage
  ) {
    return error.serverMessage
  }
  return null
}

/**
 * Mensagem de campo para as recusas de senha comuns às duas trocas (`/conta`
 * e `/trocar-senha`): validação sem `code` (400/422), confirmação diferente e
 * nova igual à atual. `null` = não é recusa de campo; cada tela trata o resto
 * (`CURRENT_PASSWORD_INVALID`, 401, `PasswordAlreadyChangedError`).
 */
export function passwordFieldError(error: unknown): string | null {
  const validationMessage = apiValidationMessage(error)
  if (validationMessage) return validationMessage
  if (error instanceof ApiError && error.code === AUTH_ERROR_CODES.PASSWORD_CONFIRMATION_MISMATCH) {
    return PASSWORD_MESSAGES.mismatch
  }
  if (error instanceof ApiError && error.code === AUTH_ERROR_CODES.PASSWORD_UNCHANGED) {
    return PASSWORD_MESSAGES.unchanged
  }
  return null
}

/**
 * Desfecho de uma troca de senha que falhou, comum a `/conta` e
 * `/trocar-senha` — cada tela decide só o que fazer com cada caso.
 * - `field`: recusa de campo (validação 400/422, confirmação diferente,
 *   nova igual à atual), com a mensagem;
 * - `currentInvalid`: a senha atual não confere;
 * - `temporaryExpired`: a temporária venceu;
 * - `alreadyChanged`: a troca foi ACEITA, mas a sessão não continuou (o
 *   provider já encerrou e deixou o aviso no login);
 * - `changedElsewhere`: a troca foi ACEITA, mas outra sessão entrou no meio;
 * - `sessionEnded`: `SessionEndedError` (o provider já encerrou) ou 401 que
 *   não é de domínio, com ou sem `code` — sessão (ou token restrito) acabou;
 * - `failed`: qualquer outra coisa (rede, 5xx, `code` desconhecido).
 */
export type PasswordChangeFailure =
  | { kind: 'field'; message: string }
  | { kind: 'currentInvalid' }
  | { kind: 'temporaryExpired' }
  | { kind: 'alreadyChanged' }
  | { kind: 'changedElsewhere' }
  | { kind: 'sessionEnded' }
  | { kind: 'failed' }

export function classifyPasswordChangeError(error: unknown): PasswordChangeFailure {
  if (error instanceof PasswordAlreadyChangedError) return { kind: 'alreadyChanged' }
  if (error instanceof PasswordChangedElsewhereError) return { kind: 'changedElsewhere' }
  if (error instanceof SessionEndedError) return { kind: 'sessionEnded' }
  const fieldMessage = passwordFieldError(error)
  if (fieldMessage) return { kind: 'field', message: fieldMessage }
  if (error instanceof ApiError) {
    if (error.isCurrentPasswordInvalid) return { kind: 'currentInvalid' }
    if (error.isTemporaryPasswordExpired) return { kind: 'temporaryExpired' }
    // Os 401 de domínio (`CURRENT_PASSWORD_INVALID`, `TEMPORARY_PASSWORD_EXPIRED`)
    // já saíram acima: qualquer outro 401, mesmo com `code` desconhecido, é a
    // sessão (ou o token restrito) que acabou.
    if (error.isUnauthorized) return { kind: 'sessionEnded' }
  }
  return { kind: 'failed' }
}

/**
 * Tamanho como o class-validator conta (`MinLength`/`MaxLength`, via
 * `isLength` do validator.js): em code points, não em unidades UTF-16 — um
 * emoji vale 1, não 2 —, e sem contar os seletores de variação U+FE0E/U+FE0F
 * ("❤️" é U+2764 + U+FE0F e vale 1).
 */
export function passwordLength(password: string): number {
  return [...password].filter((char) => char !== '\uFE0E' && char !== '\uFE0F').length
}

/**
 * Mesma regra da API (`ChangePasswordDto`), checada antes da chamada. Quem
 * sabe a senha atual é cada tela: `/conta` compara com o campo digitado,
 * `/trocar-senha` pergunta ao provider (a senha não sai dele).
 */
export function validateNewPassword(input: {
  newPassword: string
  confirmPassword: string
  isSameAsCurrent: (password: string) => boolean
  /** Teto do DTO da rota, quando houver (ex.: 128 no confirm do reset). */
  maxLength?: number
}): string | null {
  const length = passwordLength(input.newPassword)
  if (length < PASSWORD_MIN_LENGTH) return PASSWORD_MESSAGES.tooShort
  if (input.maxLength !== undefined && length > input.maxLength) {
    return PASSWORD_MESSAGES.tooLong(input.maxLength)
  }
  if (input.newPassword !== input.confirmPassword) return PASSWORD_MESSAGES.mismatch
  if (input.isSameAsCurrent(input.newPassword)) return PASSWORD_MESSAGES.unchanged
  return null
}
