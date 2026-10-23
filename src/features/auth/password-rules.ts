import { AUTH_ERROR_CODES, ApiError } from '../../lib/api/api-error'
import { passwordLength } from '../../lib/password-length'
import { API_CODE_MESSAGES, CLIENT_CODE_MESSAGES } from '../../lib/errors/sharedMessages'

export const PASSWORD_MIN_LENGTH = 8

/**
 * Os textos das telas de senha. Os que têm equivalente no catálogo
 * compartilhado com o App (`sharedMessages.ts`) apontam para ele, sem literal
 * próprio: a mesma situação diz a mesma frase nos dois clientes, e o teste de
 * paridade do catálogo passa a proteger também estas telas.
 */
export const PASSWORD_MESSAGES = {
  tooShort: `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  tooLong: (max: number) => `A senha pode ter no máximo ${max} caracteres.`,
  mismatch: API_CODE_MESSAGES.PASSWORD_CONFIRMATION_MISMATCH,
  rejected: 'A senha não foi aceita. Confira as regras e tente de novo.',
  unchanged: API_CODE_MESSAGES.PASSWORD_UNCHANGED,
  currentInvalid: API_CODE_MESSAGES.CURRENT_PASSWORD_INVALID,
  currentRequired: 'Informe a senha atual.',
  currentChangedSinceLogin: CLIENT_CODE_MESSAGES.LOGIN_PASSWORD_STALE,
  restrictedExpired: CLIENT_CODE_MESSAGES.PASSWORD_CHANGE_TOKEN_EXPIRED,
  temporaryExpired: 'Sua senha temporária expirou. Peça uma nova ao administrador.',
  sessionExpired: CLIENT_CODE_MESSAGES.SESSION_ENDED,
  sessionRevoked: CLIENT_CODE_MESSAGES.SESSION_REVOKED,
  otherAccountSignedIn: 'Outra conta entrou neste navegador. Entre novamente.',
  sessionUnconfirmed:
    'Não foi possível confirmar sua sessão agora. Tente novamente em instantes ou entre de novo.',
  alreadyChanged: CLIENT_CODE_MESSAGES.PASSWORD_CHANGED_SESSION_GONE,
  // Escrita do próprio usuário sobre a sua conta que encerra a sessão (PP-180).
  accessChanged: 'Seus acessos mudaram. Entre de novo.',
  // A escrita própria foi aceita, mas a sessão já tinha vencido (não revogada).
  savedButSessionExpired: 'Alteração salva. Sua sessão expirou; entre de novo.',
  // A resposta da escrita se perdeu, mas a sessão caiu: ela pode ter valido.
  accessMayHaveChanged:
    'Não foi possível confirmar a alteração, mas seus acessos podem ter mudado. Entre de novo.',
  ownAccountDeactivated:
    'Sua conta foi desativada e a sessão foi encerrada. Para voltar a entrar, peça a um administrador que a reative.',
  // PP-250: a troca de e-mail pendente foi confirmada — a credencial mudou e
  // a API encerrou todas as sessões da conta.
  emailChanged:
    'Seu e-mail de acesso foi alterado e a sessão foi encerrada. Entre de novo usando o e-mail novo.',
  // PP-250: havia uma troca pendente e a sessão foi revogada, mas nada prova
  // que foi a confirmação dela — o e-mail novo pode ainda não valer.
  emailChangeUnconfirmed:
    'Sua sessão foi encerrada. Se você confirmou o e-mail novo, entre com ele; se não, use o e-mail atual.',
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
 * Recusa de validação da API que a checagem local não previu: 400/422 SEM
 * `code` de domínio e com corpo de ValidationPipe do Nest (`message` texto ou
 * lista, lido em `serverMessage`). Vai para o campo uma mensagem traduzida,
 * nunca o texto cru (em inglês) do servidor. Qualquer outro 400/422 sem
 * `code` (proxy, HTML, corpo vazio) não é sobre a senha: `null`, e a tela
 * mostra a falha genérica.
 */
export function apiValidationMessage(error: unknown): string | null {
  if (
    error instanceof ApiError &&
    (error.status === 400 || error.status === 422) &&
    !error.code &&
    Boolean(error.serverMessage)
  ) {
    return PASSWORD_MESSAGES.rejected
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
 * - `sessionEnded`: `SessionEndedError` (o provider já encerrou) ou 401 que
 *   não é de domínio, com ou sem `code` — sessão (ou token restrito) acabou;
 * - `failed`: qualquer outra coisa (rede, 5xx, `code` desconhecido).
 */
export type PasswordChangeFailure =
  | { kind: 'field'; message: string }
  | { kind: 'currentInvalid' }
  | { kind: 'temporaryExpired' }
  | { kind: 'alreadyChanged' }
  | { kind: 'sessionEnded' }
  | { kind: 'failed' }

export function classifyPasswordChangeError(error: unknown): PasswordChangeFailure {
  if (error instanceof PasswordAlreadyChangedError) return { kind: 'alreadyChanged' }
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
