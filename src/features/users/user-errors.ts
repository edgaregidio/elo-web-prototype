import { ApiError } from '../../lib/api/api-error'
import { API_CODE_MESSAGES } from '../../lib/errors/sharedMessages'
import { sameEmail } from '../../lib/email'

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

/**
 * PP-250 — as recusas de e-mail das escritas de usuário (`POST /users`,
 * `PATCH /users/{id}`), com o texto do catálogo compartilhado. Cada página
 * espalha este mapa no `byCode` do `describeApiError`.
 */
export const USER_EMAIL_CODE_MESSAGES = {
  EMAIL_TAKEN: API_CODE_MESSAGES.EMAIL_TAKEN,
  LOGIN_EMAIL_MISMATCH: API_CODE_MESSAGES.LOGIN_EMAIL_MISMATCH,
  EMAIL_CHANGE_UNAVAILABLE: API_CODE_MESSAGES.EMAIL_CHANGE_UNAVAILABLE,
} as const

/**
 * PP-358/PP-367 — as recusas de atribuir um perfil (`POST /users`,
 * `PATCH /users/{id}` com `roleId`): arquivado (409), de outro tipo que o
 * da conta (400) ou com flag exclusiva da GAV numa conta de parceiro (403).
 * `SUPERADMIN_REQUIRED` (perfil restrito) já vem de
 * `COMMON_API_ERROR_MESSAGES`. Antes do `byStatus`, para não cair no 409 de
 * "e-mail em uso".
 */
export const PROFILE_ASSIGNMENT_CODE_MESSAGES = {
  PROFILE_ARCHIVED: API_CODE_MESSAGES.PROFILE_ARCHIVED,
  PROFILE_KIND_MISMATCH: API_CODE_MESSAGES.PROFILE_KIND_MISMATCH,
  // 403: o perfil carrega flag exclusiva da GAV e a conta é de parceiro. Sem
  // isto cairia no 403 genérico ("sem permissão"), que não é o caso.
  GAV_ONLY_FLAG_ON_PARTNER: API_CODE_MESSAGES.GAV_ONLY_FLAG_ON_PARTNER,
} as const

/**
 * A recusa é sobre o endereço digitado no campo "E-mail"? Então ela aparece
 * também embaixo do campo (além do toast): `EMAIL_TAKEN` — outro endereço
 * resolve — e `LOGIN_EMAIL_MISMATCH`. `EMAIL_CHANGE_UNAVAILABLE` não: nenhum
 * endereço resolve, é o ambiente. `null` = não é do campo.
 */
export function emailFieldErrorOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === 'EMAIL_TAKEN') return USER_EMAIL_CODE_MESSAGES.EMAIL_TAKEN
  if (error.code === 'LOGIN_EMAIL_MISMATCH') return USER_EMAIL_CODE_MESSAGES.LOGIN_EMAIL_MISMATCH
  return null
}

/**
 * O aviso depois de um PATCH que pediu a troca de e-mail (PP-250): a troca
 * fica pendente até o endereço novo confirmar. Só quando a pendência da
 * resposta É o endereço enviado (`requested`): uma mudança só de caixa grava
 * direto e deixa intacta uma troca pendente que já existia — nenhum link saiu
 * agora, e o aviso não pode dizer que saiu. `null` também quando a resposta
 * não traz troca pendente (o e-mail reenviado era o atual, ou uma API
 * anterior).
 */
export function pendingEmailNotice(
  user: { pendingEmail?: string | null; active?: boolean } | null | undefined,
  requested: string | undefined,
) {
  const pending = user?.pendingEmail?.trim()
  if (!pending || !sameEmail(pending, requested)) return null
  // Conta inativa depois do PATCH: a entrega descarta o link, e quem o manda
  // de verdade é a reativação.
  if (user?.active === false) {
    return {
      title: 'Troca de e-mail pendente',
      description: `A troca para ${pending} fica pendente. ${PENDING_LINK_ON_REACTIVATION}`,
    }
  }
  return {
    title: 'Confirmação de e-mail enviada',
    description: `Enviamos um link para ${pending}. O e-mail atual continua valendo para entrar até o novo ser confirmado.`,
  }
}

/**
 * PP-419: o e-mail de uma conta que não tinha nenhum (legado) não fica
 * pendente — a API o grava na hora como e-mail e login, ainda não validado, e
 * manda o link de validação (quando a validação está ligada, o que a tela não
 * sabe: o texto não afirma o envio). Só quando o e-mail da resposta É o
 * enviado e a conta não tinha e-mail antes. Uma mudança só de caixa também
 * grava direto, mas é outro aviso (`caseOnlyEmailNotice`).
 */
export function emailFilledNotice(
  user: { email?: string | null; active?: boolean } | null | undefined,
  requested: string | undefined,
  previousEmail: string | null | undefined,
) {
  if (requested === undefined || previousEmail?.trim()) return null
  const written = user?.email?.trim()
  if (!written || !sameEmail(written, requested)) return null
  return {
    title: 'E-mail cadastrado',
    // Conta inativa depois do PATCH: a API só manda o link na reativação.
    description:
      user?.active === false
        ? `${written} já é o e-mail de entrada. ${EMAIL_LINK_ON_REACTIVATION}`
        : `${written} já é o e-mail de entrada. Se a validação de e-mail estiver ativa, enviamos um link para validá-lo.`,
  }
}

/** PP-419: a ajuda do campo "E-mail" na edição de uma conta sem e-mail. */
export const EMAIL_FILL_HELP =
  'O e-mail passa a valer na hora. Se a validação de e-mail estiver ativa, enviaremos um link para validá-lo.'

/**
 * A ajuda do campo "E-mail" das telas de usuário (criação e edição). Conta
 * SEM e-mail (`null` ou vazio na resposta — PP-419): cadastro, não troca; se
 * o formulário a deixa inativa, o link só sai na reativação. `undefined` (a
 * conta ainda não chegou, ou uma API que omite o campo — que fica desligado)
 * não é "sem e-mail": vale a ajuda da troca.
 */
export function emailHelpText({
  editing,
  loadedEmail,
  active,
}: {
  editing: boolean
  loadedEmail: string | null | undefined
  active: boolean
}): string {
  if (!editing) return 'É o e-mail que o usuário vai usar para entrar.'
  if (loadedEmail !== undefined && !loadedEmail?.trim()) {
    return active
      ? EMAIL_FILL_HELP
      : `O e-mail passa a valer na hora. ${EMAIL_LINK_ON_REACTIVATION}`
  }
  return 'É o e-mail de entrada do usuário. Um e-mail novo só passa a valer depois de confirmado pelo link enviado a ele.'
}

/**
 * A conta como estava ANTES do PATCH, no que decide o aviso do e-mail: o
 * e-mail atual, se ele estava validado e a troca pendente que havia.
 */
export interface EmailBeforeWrite {
  email: string | null | undefined
  emailVerified?: boolean
  pendingEmail?: string | null
}

/**
 * PP-250: uma mudança só de caixa (`Ana@` → `ana@`) grava direto, sem troca
 * pendente. Numa conta com o e-mail AINDA NÃO validado e sem troca pendente,
 * a API invalida o link anterior (era para a grafia velha) e manda um novo
 * para a grafia nova — só se a conta está ativa depois do PATCH; inativa, o
 * link sai quando ela for reativada. E-mail já validado (o atual não muda de
 * dono) ou com troca pendente (o link em jogo é o do endereço pendente):
 * nenhum link sai — fica no "Usuário atualizado" (`null`).
 */
export function caseOnlyEmailNotice(
  user:
    | {
        email?: string | null
        emailVerified?: boolean
        pendingEmail?: string | null
        active?: boolean
      }
    | null
    | undefined,
  requested: string | undefined,
  before: EmailBeforeWrite,
) {
  if (requested === undefined || !before.email) return null
  const written = user?.email?.trim()
  const previous = before.email.trim()
  if (!sameEmail(requested, previous) || requested.trim() === previous) return null
  if (!written || !sameEmail(written, requested)) return null
  // A mudança só de caixa não mexe na marca de validação: a resposta diz se
  // o e-mail estava validado NA HORA do PATCH (a dona pode ter validado depois
  // de a tela carregar — a validação não move a `version`). O de antes só vale
  // para uma API que omita o campo.
  const verified = user?.emailVerified ?? before.emailVerified
  if (verified !== false || before.pendingEmail?.trim() || user?.pendingEmail?.trim()) {
    return null
  }
  if (user?.active === false) {
    return { title: 'E-mail atualizado', description: EMAIL_LINK_ON_REACTIVATION }
  }
  return {
    title: 'E-mail atualizado',
    description: `Se a validação de e-mail estiver ativa, enviamos um link de validação para ${written}; o link anterior deixou de valer.`,
  }
}

/**
 * Troca pendente numa conta inativa: o link de confirmação sai na
 * reativação (a entrega descarta os links de uma conta inativa).
 */
export const PENDING_LINK_ON_REACTIVATION =
  'Se a validação de e-mail estiver ativa, o link de confirmação será enviado quando a conta for reativada.'

/**
 * Conta inativa: a API guarda o link de validação para a reativação — que
 * não manda nada com a validação desligada (PP-419: o cadastro do e-mail vale
 * com ela ligada ou desligada), daí a ressalva.
 */
export const EMAIL_LINK_ON_REACTIVATION =
  'Se a validação de e-mail estiver ativa, o link de validação será enviado quando a conta for reativada.'

/**
 * O aviso do e-mail depois de um PATCH (`requested` = o e-mail enviado), um
 * só, igual nas duas páginas: troca pendente (`pendingEmailNotice`),
 * cadastro numa conta sem e-mail (`emailFilledNotice`) ou mudança só de caixa
 * (`caseOnlyEmailNotice`). `null`: fica no "Usuário atualizado".
 */
export function emailSaveNotice(
  user:
    | {
        email?: string | null
        emailVerified?: boolean
        pendingEmail?: string | null
        active?: boolean
      }
    | null
    | undefined,
  requested: string | undefined,
  before: EmailBeforeWrite,
) {
  return (
    pendingEmailNotice(user, requested) ??
    emailFilledNotice(user, requested, before.email) ??
    caseOnlyEmailNotice(user, requested, before)
  )
}

/**
 * PP-378 — as recusas de `POST /users/{id}/conversion`. Locais da web (o app
 * não converte contas), por isso fora do catálogo compartilhado; os códigos
 * que já estão lá usam o texto de lá (`FORBIDDEN_ESTABLISHMENT`,
 * `PROFILE_*`, `GAV_ONLY_FLAG_ON_PARTNER` via
 * `PROFILE_ASSIGNMENT_CODE_MESSAGES`). `SUPERADMIN_REQUIRED` vem de
 * `COMMON_API_ERROR_MESSAGES` e `USER_VERSION_CONFLICT` de
 * `USER_WRITE_CODE_MESSAGES`. Nenhum texto manda "tentar de novo": são
 * recusas determinísticas.
 */
export const USER_CONVERSION_CODE_MESSAGES = {
  ...PROFILE_ASSIGNMENT_CODE_MESSAGES,
  FORBIDDEN_ESTABLISHMENT: API_CODE_MESSAGES.FORBIDDEN_ESTABLISHMENT,
  // Neutro: vale para os dois sentidos (a conta já está no tipo pedido,
  // normalmente porque outra pessoa a converteu).
  USER_CONVERSION_SAME_KIND:
    'Este usuário já é do tipo escolhido, provavelmente convertido por outra pessoa. A tela foi atualizada.',
  CANNOT_CONVERT_OWN_ACCOUNT:
    'A própria conta não pode ser convertida. Peça a outro administrador.',
  CANNOT_CONVERT_SUPERADMIN: 'Contas Pagana não podem ser convertidas.',
  CENTRAL_MOVE_REQUIRES_SUPERADMIN:
    'Só um superadmin Pagana converte um usuário de parceiro para GAV.',
  SHARED_ESTABLISHMENT_REQUIRES_SUPERADMIN:
    'Este estabelecimento é compartilhado entre empresas; só um superadmin Pagana pode converter um usuário para ele.',
  UNCLASSIFIED_ESTABLISHMENT_REQUIRES_SUPERADMIN:
    'Este estabelecimento ainda não está ligado a nenhuma empresa; só um superadmin Pagana pode converter um usuário para ele.',
  ACCOUNT_SPANS_OUTSIDE_SCOPE:
    'Esta conta tem vínculos com empresas fora do seu escopo; só um superadmin Pagana pode convertê-la.',
  PERMISSION_PREREQUISITE_MISSING:
    'O perfil escolhido inclui permissões que dependem de outras que ele não tem. Escolha outro perfil.',
} as const

/** 400 sem código e fallback da conversão: recusas, não falha passageira. */
export const USER_CONVERSION_STATUS_MESSAGES = {
  ...USER_ACCESS_STATUS_MESSAGES,
  400: 'A API recusou os dados da conversão. Confira o estabelecimento e o perfil escolhidos.',
} as const
