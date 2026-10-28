import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import { PASSWORD_MESSAGES } from './password-rules'
import type { SessionEndReason } from './storage/token-store'

/** Um aviso de fim de sessão para o `/login`: título curto e o texto. */
export interface SessionEndNoticeText {
  title: string
  message: string
}

/**
 * Os motivos de fim de sessão que deixam aviso no `/login` — os do
 * `token-store` (menos o logout voluntário, que é silencioso) e a troca
 * obrigatória (`PASSWORD_CHANGE_REQUIRED`, como no app).
 */
export type SessionEndNoticeKind = Exclude<SessionEndReason, 'logout'> | 'password_change_required'

/**
 * O título e o texto de cada aviso. Os textos são os que a web já mostrava
 * (`PASSWORD_MESSAGES`, que aponta para o catálogo compartilhado); os títulos
 * seguem os do app (`SESSION_END_NOTICES`, `sessionErrors.ts`): "Senha
 * alterada" para a troca aceita, "Nova senha necessária" para a troca
 * obrigatória e "Sessão encerrada" para o resto.
 *
 * `password_change_required`: o backend só devolve `PASSWORD_CHANGE_REQUIRED`
 * para o token restrito fora de `POST /auth/change-password`, e a web só usa
 * esse token ali — hoje nenhum fluxo da web o enfileira; fica no catálogo
 * para quem vier a encerrar a sessão por esse motivo.
 */
export const SESSION_END_NOTICES: Record<SessionEndNoticeKind, SessionEndNoticeText> = {
  expired: { title: 'Sessão encerrada', message: PASSWORD_MESSAGES.sessionExpired },
  password_changed: { title: 'Senha alterada', message: PASSWORD_MESSAGES.alreadyChanged },
  access_changed: { title: 'Sessão encerrada', message: PASSWORD_MESSAGES.accessChanged },
  deactivated: { title: 'Sessão encerrada', message: PASSWORD_MESSAGES.ownAccountDeactivated },
  access_may_have_changed: {
    title: 'Sessão encerrada',
    message: PASSWORD_MESSAGES.accessMayHaveChanged,
  },
  email_changed: { title: 'Sessão encerrada', message: PASSWORD_MESSAGES.emailChanged },
  email_change_unconfirmed: {
    title: 'Sessão encerrada',
    message: PASSWORD_MESSAGES.emailChangeUnconfirmed,
  },
  session_revoked: { title: 'Sessão encerrada', message: PASSWORD_MESSAGES.sessionRevoked },
  password_change_required: {
    title: 'Nova senha necessária',
    message: API_CODE_MESSAGES.PASSWORD_CHANGE_REQUIRED,
  },
}

/** O aviso do motivo gravado; `null` para o logout voluntário (silêncio). */
export function sessionEndNoticeFor(reason: SessionEndReason): SessionEndNoticeText | null {
  return reason === 'logout' ? null : SESSION_END_NOTICES[reason]
}

/**
 * Os avisos que o `AuthProvider` põe no login sem passar pelo motivo gravado
 * (outra conta entrou, restauração sem confirmação): o título de cada um.
 */
const TITLE_BY_MESSAGE = new Map<string, string>([
  ...Object.values(SESSION_END_NOTICES).map(({ title, message }) => [message, title] as const),
  [PASSWORD_MESSAGES.otherAccountSignedIn, 'Sessão encerrada'],
  [PASSWORD_MESSAGES.sessionUnconfirmed, 'Sessão não confirmada'],
])

/** O título do aviso de texto `message`; um texto sem título conhecido é "Sessão encerrada". */
export function sessionEndNoticeTitle(message: string): string {
  return TITLE_BY_MESSAGE.get(message) ?? 'Sessão encerrada'
}
