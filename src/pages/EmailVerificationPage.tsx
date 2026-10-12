import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { confirmEmailVerificationApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { useAuth } from '../features/auth/context/use-auth'
import { readEmailVerificationToken } from '../features/auth/email-verification'
import { ApiError, isNoReliableAnswer } from '../lib/api/api-error'
import { normalizeError } from '../lib/errors'

/** Rede, timeout ou 5xx: a validação pode ter sido gravada mesmo assim. */
const NO_ANSWER_HINT =
  'Se o problema continuar, abra o link de novo mais tarde — ele vale por tempo limitado.'

/** `_USED` depois de uma tentativa sem resposta nesta página: quem usou foi ela. */
const USED_BY_PREVIOUS_ATTEMPT =
  'Este link já foi usado — provavelmente pela tentativa anterior, que chegou ao servidor. Seu e-mail está validado.'

const NEW_LINK_HINT_SIGNED_IN =
  'Use o botão "Enviar link de validação" no aviso do topo do painel para receber um link novo.'
const NEW_LINK_HINT_SIGNED_OUT =
  'Entre na sua conta e use o botão "Enviar link de validação" no aviso do topo para receber um link novo.'

type Outcome =
  { kind: 'success' } | { kind: 'error'; message: string; hint: string | null; retry: boolean }

/**
 * `/validar-email#<token>` (PP-248), aberta pelo link do e-mail (PP-247).
 *
 * Pública: funciona com e sem sessão — quem tem o link prova o endereço, e a
 * confirmação não cria nem troca sessão. Com sessão na tela, relê o
 * `/auth/me` depois da resposta: o aviso de e-mail não validado some na hora.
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
  const { isAuthenticated, isInitializing, refreshProfile } = useAuth()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const started = useRef(false)
  const noAnswerBefore = useRef(false)
  const newLinkHint = isAuthenticated ? NEW_LINK_HINT_SIGNED_IN : NEW_LINK_HINT_SIGNED_OUT

  const confirm = useMutation({
    mutationFn: confirmEmailVerificationApi,
    // A página mostra o próprio resultado: nada de toast global por cima.
    meta: { skipGlobalErrorToast: true },
    onSuccess: () => {
      setOutcome({ kind: 'success' })
      void refreshProfile()
    },
    onError: (error) => {
      const message = normalizeError(error).message
      if (isNoReliableAnswer(error)) {
        noAnswerBefore.current = true
        setOutcome({ kind: 'error', message, hint: NO_ANSWER_HINT, retry: true })
        return
      }
      const code = error instanceof ApiError ? error.code : undefined
      switch (code) {
        case 'EMAIL_VERIFICATION_TOKEN_USED':
          // Usado, talvez por esta mesma pessoa: o perfil relido diz a verdade
          // para o aviso do painel.
          void refreshProfile()
          setOutcome(
            noAnswerBefore.current
              ? { kind: 'error', message: USED_BY_PREVIOUS_ATTEMPT, hint: null, retry: false }
              : { kind: 'error', message, hint: null, retry: false },
          )
          return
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

  if (outcome?.kind === 'success') {
    return (
      <AuthPageShell title="E-mail validado">
        <p role="status" className="font-semibold text-text-base">
          Pronto! Seu e-mail foi validado. Você vai receber os avisos da sua conta e pode redefinir
          a senha por ele.
        </p>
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
