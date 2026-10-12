import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'

/**
 * 403/404 de uma rota de usuário (`/users/{id}` e as ações de senha), iguais
 * na página do usuário e na criação/edição.
 */
export const USER_ACCESS_STATUS_MESSAGES = {
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
  // Rotas de admin com argon2 têm limite de taxa (429 sem `code`).
  429: 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.',
} as const

/**
 * A própria senha se troca em Minha conta (/conta), nunca pelas telas de
 * usuário. O texto é o do catálogo (`CANNOT_RESET_OWN_PASSWORD`): o aviso da
 * tela e a recusa da API dizem a mesma frase.
 */
export const OWN_PASSWORD_HINT = API_CODE_MESSAGES.CANNOT_RESET_OWN_PASSWORD
