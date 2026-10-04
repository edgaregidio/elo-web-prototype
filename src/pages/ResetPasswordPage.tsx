import React, { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { confirmPasswordResetApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { AuthSubmitButton } from '../features/auth/components/form'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
import { usePasswordMutation } from '../features/auth/hooks/use-password-mutation'
import { useAuth } from '../features/auth/context/use-auth'
import { RESET_PASSWORD_MAX_LENGTH } from '../features/auth/password-reset'
import {
  PASSWORD_MESSAGES,
  apiValidationMessage,
  validateNewPassword,
} from '../features/auth/password-rules'
import { AUTH_ERROR_CODES, ApiError, isNoReliableAnswer } from '../lib/api/api-error'
import { describeApiError } from '../lib/api/describe-api-error'

/** Rede, timeout ou 5xx: a troca pode ter sido aplicada no servidor. */
const NO_ANSWER_MESSAGE =
  'Não tivemos resposta do servidor. Se a senha tiver sido alterada, entre com ela; senão, tente de novo.'

/** TOKEN_INVALID depois de uma falha sem resposta: o link pode ter sido usado por ela. */
const MAYBE_USED_MESSAGE =
  'Este link já foi usado — talvez pela tentativa anterior. Tente entrar com a nova senha ou peça um novo link. Se você tentou outra senha depois, a que vale pode ser a PRIMEIRA que você enviou.'

/**
 * Aberta pelo link do e-mail (PP-40). Público: não pede sessão e não cria uma —
 * em sucesso o usuário volta ao login e entra com a senha nova.
 *
 * O token vem no FRAGMENTO (`/redefinir-senha#<token>`, o formato que o
 * voucher-api monta quando `PASSWORD_RESET_URL` termina em `#`): o fragmento
 * não sai do navegador — não vai para o servidor, para os logs do CDN nem no
 * cabeçalho `Referer`. Reabrir ou colar o link continua funcionando. Links
 * antigos (`/redefinir-senha/<token>`) passam por `LegacyResetLink`, que move
 * o token para o fragmento.
 */
export function ResetPasswordPage() {
  const { hash } = useLocation()
  // Sem decodificar: o token é base64url (só caracteres seguros na URL).
  const token = hash.startsWith('#') ? hash.slice(1) : ''
  // Outro link aberto na mesma aba (só o fragmento muda): formulário novo.
  return <ResetPasswordForm key={token} token={token} />
}

function ResetPasswordForm({ token }: { token: string }) {
  const navigate = useNavigate()
  const { restoreFailed, dismissRestoreNotice } = useAuth()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  // `expired`: link vencido/usado; `maybeUsed`: TOKEN_INVALID depois de uma
  // falha sem resposta nesta página — a tentativa anterior pode tê-lo usado.
  const [tokenInvalid, setTokenInvalid] = useState<'expired' | 'maybeUsed' | null>(null)
  const noAnswerBefore = useRef(false)

  const confirm = usePasswordMutation(confirmPasswordResetApi, {
    onSuccess: () => {
      // Sessão guardada que não se confirmou: sai só o aviso de "não
      // confirmada". O par fica — pode ser de outra conta ou de outra aba.
      if (restoreFailed) dismissRestoreNotice()
      setNewPassword('')
      setConfirmPassword('')
      notify.success('Senha redefinida', 'Entre com a nova senha.')
      // Sem logout: a rota só abre sem sessão na tela (`ResetPasswordRoute`).
      navigate('/login', { replace: true })
    },
    onError: (error) => {
      // Rede/timeout/5xx (429 é recusa antes do handler: não conta).
      if (isNoReliableAnswer(error)) {
        noAnswerBefore.current = true
        setFieldError(NO_ANSWER_MESSAGE)
        return
      }
      // Token inexistente, usado, vencido ou mal formado: a API responde
      // `PASSWORD_RESET_TOKEN_INVALID` para todos — decide só pelo `code`.
      if (error instanceof ApiError && error.isPasswordResetTokenInvalid) {
        setTokenInvalid(noAnswerBefore.current ? 'maybeUsed' : 'expired')
        return
      }
      // Validação (400/422 sem `code`) ou confirmação diferente: a mensagem
      // traduzida vai para o campo e o link continua valendo. (O confirm não
      // diz se a senha é igual à anterior, de propósito: seria um oráculo —
      // por isso nada de `PASSWORD_UNCHANGED` aqui.)
      const fieldMessage =
        apiValidationMessage(error) ??
        (error instanceof ApiError && error.code === AUTH_ERROR_CODES.PASSWORD_CONFIRMATION_MISMATCH
          ? PASSWORD_MESSAGES.mismatch
          : null)
      if (fieldMessage) {
        setFieldError(fieldMessage)
        return
      }
      notify.error(
        'Redefinir senha',
        describeApiError(error, {
          fallback: 'Não foi possível salvar a senha. Tente novamente em instantes.',
        }),
      )
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Sem sessão não há senha atual a comparar: a regra "diferente da atual" fica com a API.
    const localError = validateNewPassword({
      newPassword,
      confirmPassword,
      isSameAsCurrent: () => false,
      maxLength: RESET_PASSWORD_MAX_LENGTH,
    })
    if (localError) {
      setFieldError(localError)
      return
    }
    setFieldError(null)
    confirm.submit({ token, newPassword, confirmPassword })
  }

  return (
    <AuthPageShell title="Crie uma nova senha" backToLogin>
      {tokenInvalid || !token ? (
        <div role="alert" className="flex flex-col gap-4">
          <p className="font-semibold text-text-base">
            {tokenInvalid === 'maybeUsed'
              ? MAYBE_USED_MESSAGE
              : token
                ? 'Este link expirou ou já foi usado.'
                : 'Este link está incompleto. Abra de novo o link do e-mail ou peça um novo.'}
          </p>
          <Link to="/esqueci-senha" className="font-bold text-primary hover:underline">
            Pedir um novo link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <NewPasswordFields
            idPrefix="reset"
            newPassword={newPassword}
            confirmPassword={confirmPassword}
            onNewPasswordChange={setNewPassword}
            onConfirmPasswordChange={setConfirmPassword}
            error={fieldError}
            disabled={confirm.isPending}
          />
          <AuthSubmitButton pending={confirm.isPending}>Salvar nova senha</AuthSubmitButton>
        </form>
      )}
    </AuthPageShell>
  )
}
