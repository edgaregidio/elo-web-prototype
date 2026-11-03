import { apiRequest } from '../../../lib/api/api-client'
import type { AuthLock } from '../storage/token-store'
import type {
  AuthTokens,
  ChangePasswordInput,
  EmailVerificationAccepted,
  LoginCredentials,
  LoginResponse,
  PasswordResetAccepted,
  User,
} from '../types/auth.types'

/**
 * Login pelo e-mail, com o valor CRU, como digitado: o voucher-api é o dono da
 * normalização (`resolveLoginUser`: aparado e sem caixa), a mesma do pedido de
 * redefinição.
 *
 * PP-424 — na transição o e-mail vai no campo `login` (`{ login, password }`):
 * a API antiga só tem `login` no DTO (com `forbidNonWhitelisted`, um `email`
 * seria recusado), e a nova lê `login` COMO o e-mail. A troca para `email`
 * fica para a fase 2 da PP-250, quando o campo legado sair da API.
 */
export async function loginApi({ email, password }: LoginCredentials): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    op: 'auth.login',
    method: 'POST',
    body: { login: email, password },
    skipHealthNotification: false,
    skipAuth: true,
  })
}

/**
 * Troca VOLUNTÁRIA (`/conta`): roda sob a trava de credencial, que vai junto
 * (`lock`) — um access token vencido é renovado inline, dentro dela, pelo
 * caminho normal do `apiRequest`.
 */
export async function changePasswordApi(
  body: ChangePasswordInput,
  lock?: AuthLock,
): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/change-password', {
    op: 'auth.changePassword',
    method: 'POST',
    body,
    lock,
  })
}

/**
 * Troca OBRIGATÓRIA (`/trocar-senha`): `skipAuth` + o token RESTRITO como
 * bearer explícito. Ele não renova — um 401 aqui é a troca expirada, nunca
 * motivo para chamar `/auth/refresh`.
 */
export async function changePasswordWithRestrictedTokenApi(
  body: ChangePasswordInput,
  restrictedToken: string,
): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/change-password', {
    op: 'auth.changePassword',
    method: 'POST',
    body,
    skipAuth: true,
    headers: { Authorization: `Bearer ${restrictedToken}` },
  })
}

// Sem `refreshTokenApi`: a renovação só acontece por `refreshAccessToken()` do
// api-client, sob o lock compartilhado (single-flight).

/**
 * PP-446. Revoga a sessão de refresh no servidor (PP-444) — sem isso, "Sair"
 * só limpava o aparelho e o refresh token continuava bom por ~30 dias.
 * `skipAuth`: a rota autentica pelo refresh token no corpo, não por bearer.
 * `skipHealthNotification`: o chamador (`AuthContext.logoutAndReset`) já
 * engole qualquer erro — rede, 401 ou 404 de API antiga — e limpa a sessão
 * local do mesmo jeito; um aviso global de "API fora do ar" aqui seria ruído
 * para uma chamada cujo resultado o usuário nunca vê.
 */
export async function logoutApi(refreshToken: string): Promise<void> {
  return apiRequest<void>('/auth/logout', {
    op: 'auth.logout',
    method: 'POST',
    body: { refreshToken },
    skipAuth: true,
    skipHealthNotification: true,
  })
}

export async function getMeApi(
  options: { timeoutMs?: number; skipRefresh?: boolean; skipHealthNotification?: boolean } = {},
): Promise<User> {
  // `no-store`: roda a cada abertura do app, e a API não manda
  // `Cache-Control` nesta rota — sem isto, sessão, permissões,
  // `mustChangePassword` e `temporaryPasswordExpiresInSeconds` ficam à
  // mercê da heurística de cache do navegador/proxy.
  return apiRequest<User>('/auth/me', { op: 'auth.me', cache: 'no-store', ...options })
}

/**
 * PP-736/PP-747. `PATCH /auth/me` (a própria conta): `avatarKey` (chave
 * devolvida pelo presign) e `phone` (E.164); `null` apaga o campo. Só os
 * campos presentes vão no corpo.
 */
export async function updateMeApi(body: {
  avatarKey?: string | null
  phone?: string | null
}): Promise<User> {
  // O 400 da foto (chave inválida) não é o do telefone: cada um tem o próprio texto.
  const op = 'avatarKey' in body && !('phone' in body) ? 'auth.updateMeAvatar' : 'auth.updateMe'
  return apiRequest<User>('/auth/me', { op, method: 'PATCH', body })
}

/**
 * PP-40. Público; a API responde sempre o mesmo 202 (anti-enumeração).
 * Pelo e-mail, valor CRU: quem apara e ignora a caixa é a API, com a mesma
 * regra do login. PP-424: como no login, o e-mail vai no campo `login`
 * (`{ login }`) durante a transição — `email` só na fase 2 da PP-250.
 */
export async function requestPasswordResetApi(email: string): Promise<PasswordResetAccepted> {
  return apiRequest<PasswordResetAccepted>('/auth/password-reset/request', {
    op: 'auth.passwordResetRequest',
    method: 'POST',
    body: { login: email },
    skipAuth: true,
    // A página mostra a falha no próprio formulário (rede ≠ 5xx): o aviso
    // global de "API fora do ar" seria a mesma mensagem duas vezes.
    skipHealthNotification: true,
  })
}

/** PP-40. Público; 204 em sucesso. Não autentica — o usuário volta ao login. */
export async function confirmPasswordResetApi(body: {
  token: string
  newPassword: string
  confirmPassword: string
}): Promise<void> {
  return apiRequest<void>('/auth/password-reset/confirm', {
    op: 'auth.passwordResetConfirm',
    method: 'POST',
    body,
    skipAuth: true,
    // A página mostra a falha num toast próprio: o aviso global de "API fora
    // do ar" seria a mesma mensagem duas vezes.
    skipHealthNotification: true,
  })
}

/**
 * PP-247. Autenticado: manda um link novo ao e-mail ATUAL da própria conta e
 * invalida os anteriores. 202 em sucesso; 422 `EMAIL_VERIFICATION_NO_EMAIL`
 * (conta sem e-mail), 409 `EMAIL_ALREADY_VERIFIED` e 429 com `Retry-After`
 * (limite de links por hora, sem `code`).
 */
export async function requestEmailVerificationApi(): Promise<EmailVerificationAccepted> {
  return apiRequest<EmailVerificationAccepted>('/auth/email-verification', {
    op: 'auth.emailVerificationRequest',
    method: 'POST',
  })
}

/**
 * PP-247. Público: quem tem o link prova o endereço, com ou sem sessão — por
 * isso `skipAuth` (a sessão aberta pode até ser de outra conta). 204 em
 * sucesso; 400 com um `code` por motivo de recusa.
 */
export async function confirmEmailVerificationApi(token: string): Promise<void> {
  return apiRequest<void>('/auth/email-verification/confirm', {
    op: 'auth.emailVerificationConfirm',
    method: 'POST',
    body: { token },
    skipAuth: true,
    // A página mostra a falha no próprio corpo (rede ≠ 5xx): o aviso global de
    // "API fora do ar" seria a mesma mensagem duas vezes.
    skipHealthNotification: true,
  })
}
