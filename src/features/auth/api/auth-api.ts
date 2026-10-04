import { apiRequest } from '../../../lib/api/api-client'
import { ApiError } from '../../../lib/api/api-error'
import type {
  AuthTokens,
  ChangePasswordInput,
  LoginCredentials,
  LoginResponse,
  User,
} from '../types/auth.types'

function postLogin(credentials: LoginCredentials): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: credentials,
    skipHealthNotification: false,
    skipAuth: true,
  })
}

/**
 * Login com o e-mail como digitado (só `trim()`) e, se a API recusar as
 * credenciais (401 sem `code`) e houver maiúsculas, uma segunda tentativa com
 * ele em minúsculas. É a mesma regra do pedido de redefinição no voucher-api
 * (login exato primeiro, depois sem caixa), feita aqui porque o `/auth/login`
 * ainda só compara o login exato: sem isto, `Op@x.com` digitado (teclado do
 * celular, autofill) não entraria em `op@x.com`, e baixar a caixa sempre
 * deixaria de fora quem foi cadastrado como `Op@X.com`.
 */
export async function loginApi(credentials: LoginCredentials): Promise<LoginResponse> {
  const login = credentials.login.trim()
  try {
    return await postLogin({ ...credentials, login })
  } catch (error) {
    const folded = login.toLowerCase()
    const credentialsRefused =
      error instanceof ApiError && error.isUnauthorized && error.code === undefined
    if (!credentialsRefused || folded === login) throw error
    return postLogin({ ...credentials, login: folded })
  }
}

/**
 * Troca VOLUNTÁRIA (`/conta`): chamada autenticada normal. O access token
 * vencido é renovado pelo ciclo compartilhado do `api-client`; um 401 com
 * `code` (`CURRENT_PASSWORD_INVALID`) não entra nesse ciclo e chega à tela.
 */
export async function changePasswordApi(body: ChangePasswordInput): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/auth/change-password', { method: 'POST', body })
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
    method: 'POST',
    body,
    skipAuth: true,
    headers: { Authorization: `Bearer ${restrictedToken}` },
  })
}

// Sem `refreshTokenApi`: a renovação só acontece por `refreshAccessToken()` do
// api-client, sob o lock compartilhado (single-flight).

export async function getMeApi(): Promise<User> {
  // `no-store`: roda a cada abertura do app e é a primeira resposta cujo
  // `Date` pode acertar o relógio do servidor (ver server-clock.ts).
  return apiRequest<User>('/auth/me', { cache: 'no-store' })
}

/**
 * PP-40. Público; a API responde sempre o mesmo 202 (anti-enumeração).
 * Só `trim()`: a caixa fica como o usuário digitou. A API tenta primeiro o
 * login exato e só depois cai para a comparação sem caixa; normalizar aqui
 * faria dois logins que diferem só na caixa caírem na conta errada.
 */
export async function requestPasswordResetApi(login: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/password-reset/request', {
    method: 'POST',
    body: { login: login.trim() },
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
    method: 'POST',
    body,
    skipAuth: true,
    // A página mostra a falha num toast próprio: o aviso global de "API fora
    // do ar" seria a mesma mensagem duas vezes.
    skipHealthNotification: true,
  })
}
