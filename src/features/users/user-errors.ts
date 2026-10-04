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

/** A própria senha se troca em Minha conta (/conta), nunca pelas telas de usuário. */
export const OWN_PASSWORD_HINT = 'Para trocar a sua própria senha, use Minha conta.'
