import { useEffect, useRef, useState } from 'react'
import { MailWarning, X } from 'lucide-react'
import { useAuth } from '../context/use-auth'
import { dismissEmailBanner, isEmailBannerDismissed } from '../email-verification'
import { emailVerificationTarget } from '../hooks/use-resend-email-verification'
import {
  ResendEmailVerificationButton,
  ResendEmailVerificationFeedback,
} from './ResendEmailVerificationButton'

export const EMAIL_NOT_VERIFIED_TEXT =
  'Seu e-mail ainda não foi validado. Valide para receber avisos da sua conta e conseguir redefinir a senha.'

/**
 * Sem e-mail na conta não há o que validar nem para onde mandar o link. Na Web
 * de hoje só um administrador edita o e-mail de uma conta (nem `/conta` nem a
 * edição da própria conta trocam um e-mail já cadastrado): o texto manda pedir
 * a ele, sem botão.
 */
export const EMAIL_MISSING_TEXT =
  'Sua conta não tem e-mail cadastrado. Peça a um administrador para cadastrar o seu e-mail — ele é usado para receber avisos da sua conta e para redefinir a senha.'

/**
 * PP-250 — troca de e-mail pedida por um administrador e ainda não confirmada.
 * O reenvio vai para o endereço NOVO (a API manda para o pendente e não olha
 * se o atual já está validado), então o aviso aparece mesmo com o e-mail atual
 * validado: é o único caminho, além de `/conta`, para pedir um link novo.
 */
function pendingEmailText(pendingEmail: string, hasCurrentEmail: boolean): string {
  // Sem e-mail atual (conta legada que nunca teve um), não há "troca" nem
  // e-mail que "continua valendo": é o cadastro do primeiro endereço.
  if (!hasCurrentEmail) {
    return `Confirme o e-mail ${pendingEmail} para concluir o cadastro do seu acesso.`
  }
  return `Confirme o novo e-mail (${pendingEmail}) para concluir a troca. Até lá, o e-mail atual continua valendo para entrar.`
}

/** Não revalidar o perfil mais de uma vez nesse intervalo ao voltar para a aba. */
const FOCUS_REFRESH_INTERVAL_MS = 30_000

/**
 * PP-248 — aviso persistente de e-mail não validado, no topo de toda tela
 * autenticada (vive no `DefaultLayout`).
 *
 * Só com a validação ligada no ambiente (`emailVerificationEnabled === true`
 * no `/auth/me`): desligada, todo mundo seria "não validado" e o reenvio
 * diria "Link enviado" sem mandar nada.
 *
 * Aparece com `emailVerified === false` vindo do `/auth/me`: o usuário lido
 * do token não tem o campo, e "ainda não sabemos" não é "não validado" — sem
 * isso o aviso piscaria a cada entrada. PP-250: aparece também com uma troca
 * de e-mail pendente (`pendingEmail`), mesmo com o atual validado — aí o texto
 * e o "Link enviado para" falam do endereço novo.
 *
 * Fechar esconde só até a próxima sessão (`dismissEmailBanner`). Validar em
 * outra aba: ao voltar para esta, o perfil é relido e o aviso some (com troca
 * pendente, a releitura também descobre a sessão encerrada pela troca).
 */
export function EmailVerificationBanner() {
  const { user, refreshProfile, settleSessionAfterEmailConfirm } = useAuth()
  const userId = user?.id ?? null
  // Com a validação desligada no ambiente, nenhuma conta é validada e o
  // reenvio não manda nada: sem o aviso de validação (`emailVerificationEnabled`).
  // Fica só o pedido de cadastro de uma conta SEM e-mail: ele não depende da
  // validação (o e-mail é a credencial, e o cadastro vale com a chave
  // desligada) e não tem botão de reenvio (sem destino).
  const enabled = user?.emailVerificationEnabled === true
  const email = user?.email?.trim() || null
  const unverified = user?.emailVerified === false && (enabled || !email)
  const pendingEmail = (enabled && user?.pendingEmail?.trim()) || null

  const [dismissedFor, setDismissedFor] = useState<string | null>(() =>
    userId && isEmailBannerDismissed(userId) ? userId : null,
  )

  // Validou em outra aba (o link do e-mail abre uma nova): ao voltar para esta,
  // relê o perfil — no máximo uma vez a cada `FOCUS_REFRESH_INTERVAL_MS`.
  // Com uma troca pendente, a releitura é a de depois de uma confirmação
  // (`settleSessionAfterEmailConfirm`, sem prova da página): confirmar a troca
  // — em outra aba ou em outro aparelho — encerra as sessões da conta, e o
  // `SESSION_REVOKED` do portão não vira um `/auth/me` com refresh que
  // acabaria em "sua sessão expirou". Sem a prova, porém, a revogação pode ter
  // vindo de outra subida do `tokenVersion` (acessos, vínculos, senha): o fim
  // é `email_change_unconfirmed`, com aviso neutro ("se você confirmou o
  // e-mail novo, entre com ele; se não, use o atual"). Sem resposta, a sessão
  // fica.
  const watching = unverified || pendingEmail !== null
  const lastFocusRefresh = useRef(0)
  useEffect(() => {
    if (!watching) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastFocusRefresh.current < FOCUS_REFRESH_INTERVAL_MS) return
      lastFocusRefresh.current = now
      if (pendingEmail) void settleSessionAfterEmailConfirm()
      else void refreshProfile()
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [watching, pendingEmail, refreshProfile, settleSessionAfterEmailConfirm])

  if (!user || (!unverified && !pendingEmail) || dismissedFor === user.id) return null

  const canResend = emailVerificationTarget(user) !== null
  const regionLabel = pendingEmail
    ? 'Aviso de troca de e-mail pendente'
    : 'Aviso de e-mail não validado'
  const closeLabel = pendingEmail
    ? 'Fechar aviso de troca de e-mail pendente'
    : 'Fechar aviso de e-mail não validado'

  return (
    <div
      role="region"
      aria-label={regionLabel}
      className="border-b border-amber-300/60 bg-amber-50 px-6 py-3 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100 md:px-10"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2">
        <MailWarning size={20} aria-hidden="true" className="shrink-0" />
        <p className="min-w-0 flex-1 text-sm font-semibold">
          {pendingEmail
            ? pendingEmailText(pendingEmail, email !== null)
            : email
              ? EMAIL_NOT_VERIFIED_TEXT
              : EMAIL_MISSING_TEXT}
        </p>
        {canResend && <ResendEmailVerificationButton feedback="none" />}
        <button
          type="button"
          aria-label={closeLabel}
          title="Fechar até a próxima sessão"
          onClick={() => {
            dismissEmailBanner(user.id)
            setDismissedFor(user.id)
          }}
          className="cursor-pointer rounded-lg p-1 hover:bg-amber-200/60 dark:hover:bg-amber-800/40"
        >
          <X size={16} aria-hidden="true" />
        </button>
        <ResendEmailVerificationFeedback className="basis-full text-sm font-medium" />
      </div>
    </div>
  )
}
