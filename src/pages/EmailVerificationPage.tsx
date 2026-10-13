import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { confirmEmailVerificationApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { useAuth } from '../features/auth/context/use-auth'
import { readEmailVerificationToken } from '../features/auth/email-verification'
import { PASSWORD_MESSAGES } from '../features/auth/password-rules'
import { ApiError, isNoReliableAnswer } from '../lib/api/api-error'
import { normalizeError } from '../lib/errors'

/** Rede, timeout ou 5xx: a validação pode ter sido gravada mesmo assim. */
const NO_ANSWER_HINT =
  'Se o problema continuar, abra o link de novo mais tarde — ele vale por tempo limitado.'

/** `_USED` depois de uma tentativa sem resposta nesta página: quem usou foi ela. */
const USED_BY_PREVIOUS_ATTEMPT =
  'Este link já foi usado — provavelmente pela tentativa anterior, que chegou ao servidor. Seu e-mail está validado.'

/**
 * Onde pedir um link novo: o aviso do topo do painel (e-mail não validado ou,
 * PP-250, troca de e-mail pendente — os dois têm o botão) e `/conta` (ao lado
 * da troca pendente).
 */
const NEW_LINK_HINT_SIGNED_IN =
  'Use o botão "Enviar link de validação" no aviso do topo do painel ou em Minha conta para receber um link novo.'
const NEW_LINK_HINT_SIGNED_OUT =
  'Entre na sua conta e use o botão "Enviar link de validação" no aviso do topo do painel ou em Minha conta para receber um link novo.'

/**
 * PP-250: o endereço confirmado já era de outra conta quando o link foi
 * aberto (409 `EMAIL_TAKEN`, só na confirmação de uma TROCA pendente). Nada
 * mudou: o e-mail atual continua valendo, e quem resolve é um administrador.
 */
const EMAIL_TAKEN_HINT =
  'A troca de e-mail não foi feita: o e-mail atual da conta continua valendo para entrar. Peça a um administrador para cadastrar outro endereço.'

type Outcome =
  // `sessionEnded`: `'proven'` — a troca desta conta foi aplicada (a sessão
  // revogada foi vista); `'unconfirmed'` — a sessão acabou sem essa prova (o
  // link pode ser de outra conta): aviso neutro, nunca "E-mail alterado".
  | { kind: 'success'; sessionEnded: false | 'proven' | 'unconfirmed' }
  | { kind: 'error'; message: string; hint: string | null; retry: boolean }

/**
 * `/validar-email#<token>` (PP-248), aberta pelo link do e-mail (PP-247).
 *
 * Pública: funciona com e sem sessão — quem tem o link prova o endereço, e a
 * confirmação não cria sessão. Com sessão na tela, relê o `/auth/me` depois
 * da resposta: o aviso de e-mail não validado some na hora.
 *
 * PP-250: o link de uma TROCA de e-mail pendente (pedida por um
 * administrador) aplica a troca — o endereço novo vira o de entrar — e a API
 * encerra todas as sessões da conta. A resposta (204) é a mesma; quem
 * descobre é a releitura (`settleSessionAfterEmailConfirm`, `SESSION_REVOKED`).
 * Encerrada, a tela diz que o e-mail de acesso mudou e pede para entrar de
 * novo com ele, em vez do "sua sessão expirou".
 *
 * Confirma sozinha ao abrir, UMA vez por token (o link é de uso único: uma
 * segunda chamada — o duplo efeito do StrictMode, um re-render — responderia
 * "já usado"). Espera a restauração da sessão terminar antes, para que o
 * `/auth/me` relido seja o de depois da confirmação.
 */
export function EmailVerificationPage() {
  const token = readEmailVerificationToken(useLocation())
  // Outro link aberto na mesma aba (só o fragmento muda): estado novo.
  return <EmailVerificationConfirm key={token} token={token} />
}

function EmailVerificationConfirm({ token }: { token: string }) {
  const { isAuthenticated, isInitializing, settleSessionAfterEmailConfirm } = useAuth()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const started = useRef(false)
  const noAnswerBefore = useRef(false)
  const newLinkHint = isAuthenticated ? NEW_LINK_HINT_SIGNED_IN : NEW_LINK_HINT_SIGNED_OUT

  const confirm = useMutation({
    mutationFn: confirmEmailVerificationApi,
    // A página mostra o próprio resultado: nada de toast global por cima.
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      // Espera a releitura: se a sessão acabou (troca de e-mail aplicada), a
      // tela de sucesso já nasce dizendo isso, sem piscar o "Ir para o painel".
      // O 204 com troca pendente na tela: a troca PODE ter sido aplicada. Só a
      // sessão revogada vista prova que foi a DESTA conta (`'ended'`); sem
      // resposta, o fim é neutro — o link pode ser de outra conta.
      const session = await settleSessionAfterEmailConfirm({ confirmed: true })
      setOutcome({
        kind: 'success',
        sessionEnded:
          session === 'ended' ? 'proven' : session === 'endedUnconfirmed' ? 'unconfirmed' : false,
      })
    },
    onError: async (error) => {
      const message = normalizeError(error).message
      if (isNoReliableAnswer(error)) {
        noAnswerBefore.current = true
        setOutcome({ kind: 'error', message, hint: NO_ANSWER_HINT, retry: true })
        return
      }
      const code = error instanceof ApiError ? error.code : undefined
      switch (code) {
        case 'EMAIL_VERIFICATION_TOKEN_USED': {
          // Usado, talvez por esta mesma pessoa (a tentativa anterior sem
          // resposta, outra aba): se era o link de uma TROCA pendente, a
          // sessão pode ter acabado com ela — a mesma releitura do sucesso,
          // nunca o `/auth/me` com refresh, que encerraria como "expirou".
          // Depois de uma tentativa sem resposta DESTA página, o "já usado" é a
          // mesma prova do sucesso; sem ela, pode ter sido outra aba ou outro
          // link — sem resposta da releitura, a sessão fica.
          const usedByPrevious = noAnswerBefore.current
          const session = await settleSessionAfterEmailConfirm({ confirmed: usedByPrevious })
          if (session === 'ended' || session === 'endedUnconfirmed') {
            // Sem a prova da tentativa anterior, a sessão revogada não diz que
            // a troca foi aplicada (o `tokenVersion` sobe por outros motivos);
            // com ela mas sem a revogação vista, o link pode ser de outra
            // conta: o mesmo aviso neutro do login, nunca "E-mail alterado".
            setOutcome(
              session === 'ended'
                ? { kind: 'success', sessionEnded: 'proven' }
                : {
                    kind: 'error',
                    message,
                    hint: PASSWORD_MESSAGES.emailChangeUnconfirmed,
                    retry: false,
                  },
            )
            return
          }
          setOutcome(
            usedByPrevious
              ? { kind: 'error', message: USED_BY_PREVIOUS_ATTEMPT, hint: null, retry: false }
              : { kind: 'error', message, hint: null, retry: false },
          )
          return
        }
        case 'EMAIL_VERIFICATION_TOKEN_EXPIRED':
          setOutcome({ kind: 'error', message, hint: newLinkHint, retry: false })
          return
        case 'EMAIL_VERIFICATION_TOKEN_SUPERSEDED':
        case 'EMAIL_VERIFICATION_ADDRESS_CHANGED':
          setOutcome({
            kind: 'error',
            message,
            hint: `Não chegou? ${newLinkHint}`,
            retry: false,
          })
          return
        case 'EMAIL_VERIFICATION_TOKEN_INVALID':
          setOutcome({ kind: 'error', message, hint: newLinkHint, retry: false })
          return
        case 'EMAIL_TAKEN':
          setOutcome({ kind: 'error', message, hint: EMAIL_TAKEN_HINT, retry: false })
          return
        default:
          // 429 (limite da borda), 400 sem `code` e o que mais vier: o texto
          // do catálogo; tentar de novo não gasta nada que já não tenha falhado.
          setOutcome({
            kind: 'error',
            message,
            hint: null,
            retry: error instanceof ApiError && error.status === 429,
          })
      }
    },
  })

  const { mutate } = confirm
  useEffect(() => {
    if (!token || isInitializing || started.current) return
    started.current = true
    mutate(token)
  }, [token, isInitializing, mutate])

  const homeLink = isAuthenticated ? (
    <Link to="/" className="self-center text-sm font-bold text-text-muted hover:text-primary">
      Ir para o painel
    </Link>
  ) : (
    <Link to="/login" className="self-center text-sm font-bold text-text-muted hover:text-primary">
      Ir para o login
    </Link>
  )

  if (!token) {
    return (
      <AuthPageShell title="Validar e-mail">
        <p role="alert" className="font-semibold text-text-base">
          Este link está incompleto. Abra de novo o link do e-mail, inteiro.
        </p>
        {homeLink}
      </AuthPageShell>
    )
  }

  if (outcome?.kind === 'success' && outcome.sessionEnded === 'unconfirmed') {
    return (
      <AuthPageShell title="Link confirmado">
        <div role="status" className="flex flex-col gap-3">
          <p className="font-semibold text-text-base">O link de validação foi confirmado.</p>
          <p className="text-sm font-medium text-text-muted">
            {PASSWORD_MESSAGES.emailChangeUnconfirmed}
          </p>
        </div>
        {homeLink}
      </AuthPageShell>
    )
  }

  if (outcome?.kind === 'success' && outcome.sessionEnded === 'proven') {
    return (
      <AuthPageShell title="E-mail alterado">
        <div role="status" className="flex flex-col gap-3">
          <p className="font-semibold text-text-base">
            Pronto! Seu novo e-mail foi confirmado e agora é ele que você usa para entrar.
          </p>
          <p className="text-sm font-medium text-text-muted">
            Por segurança, sua sessão foi encerrada. Entre de novo usando o e-mail novo.
          </p>
        </div>
        {homeLink}
      </AuthPageShell>
    )
  }

  if (outcome?.kind === 'success') {
    return (
      <AuthPageShell title="E-mail validado">
        <div role="status" className="flex flex-col gap-3">
          <p className="font-semibold text-text-base">
            Pronto! Seu e-mail foi validado. Você vai receber os avisos da sua conta e pode
            redefinir a senha por ele.
          </p>
          {/* Sem sessão, a tela não sabe se o link era de uma troca de e-mail
              (a resposta é a mesma): a frase cobre os dois casos. */}
          {!isAuthenticated && (
            <p className="text-sm font-medium text-text-muted">
              Se este endereço substitui o e-mail anterior da sua conta, use-o para entrar a partir
              de agora.
            </p>
          )}
        </div>
        {homeLink}
      </AuthPageShell>
    )
  }

  if (outcome?.kind === 'error') {
    return (
      <AuthPageShell title="Validar e-mail">
        <div role="alert" className="flex flex-col gap-3">
          <p className="font-semibold text-text-base">{outcome.message}</p>
          {outcome.hint && <p className="text-sm font-medium text-text-muted">{outcome.hint}</p>}
        </div>
        {outcome.retry && (
          <button
            type="button"
            onClick={() => {
              setOutcome(null)
              confirm.mutate(token)
            }}
            className="cursor-pointer rounded-2xl bg-primary px-8 py-3 font-bold text-white hover:bg-primary-hover"
          >
            Tentar de novo
          </button>
        )}
        {homeLink}
      </AuthPageShell>
    )
  }

  return (
    <AuthPageShell title="Validar e-mail">
      <p role="status" className="font-semibold text-text-muted">
        Validando seu e-mail...
      </p>
    </AuthPageShell>
  )
}
