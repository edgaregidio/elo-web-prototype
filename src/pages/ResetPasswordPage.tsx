import React, { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
import { confirmPasswordResetApi } from '../features/auth/api/auth-api'
import { AuthPageShell } from '../features/auth/components/AuthPageShell'
import { NewPasswordFields } from '../features/auth/components/NewPasswordFields'
import { useSubmitLock } from '../features/auth/hooks/use-submit-lock'
import { RESET_PASSWORD_MAX_LENGTH } from '../features/auth/password-reset'
import { passwordFieldError, validateNewPassword } from '../features/auth/password-rules'
import { ApiError } from '../lib/api/api-error'
import { describeApiError } from '../lib/api/describe-api-error'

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
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [tokenInvalid, setTokenInvalid] = useState(false)
  const lock = useSubmitLock()

  const confirm = useMutation({
    mutationFn: confirmPasswordResetApi,
    // Offline, a mutation não fica pausada em silêncio: o envio sai e a falha
    // de rede aparece na tela.
    networkMode: 'always',
    // A senha nova vai em `variables`: `reset()` ao terminar (em `onSettled`,
    // abaixo) e `gcTime` curto para a mutation cache não guardá-la.
    gcTime: 1000,
  })

  // Desfechos nos callbacks do `mutate`, não nas opções do hook: eles não
  // rodam depois que este formulário desmonta — a resposta de um link antigo
  // (outro link aberto na mesma aba troca a `key`) não navega para fora do
  // novo nem mostra o erro dele.
  const onSuccess = () => {
    setNewPassword('')
    setConfirmPassword('')
    notify.success('Senha redefinida', 'Entre com a nova senha.')
    // Sem logout: a rota só abre sem sessão (`PasswordResetRoute`).
    navigate('/login', { replace: true })
  }
  const onError = (error: unknown) => {
    const fieldMessage = passwordFieldError(error)
    // Token inexistente, usado, vencido ou mal formado: a API responde
    // `PASSWORD_RESET_TOKEN_INVALID` para todos — decide só pelo `code`.
    if (error instanceof ApiError && error.isPasswordResetTokenInvalid) {
      setTokenInvalid(true)
    } else if (fieldMessage) {
      // Confirmação diferente ou outra recusa de validação da senha (ex.:
      // acima do limite do DTO): a mensagem vai para o campo e o link
      // continua valendo.
      setFieldError(fieldMessage)
    } else {
      notify.error(
        'Redefinir senha',
        describeApiError(error, {
          fallback: 'Não foi possível salvar a senha. Tente novamente em instantes.',
        }),
      )
    }
  }

  // Também no `mutate`: um `reset()` nas opções do hook rodaria ANTES destes
  // callbacks e os cancelaria.
  const onSettled = () => {
    lock.release()
    confirm.reset()
  }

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
    if (!lock.acquire()) return
    setFieldError(null)
    confirm.mutate({ token, newPassword, confirmPassword }, { onSuccess, onError, onSettled })
  }

  return (
    <AuthPageShell title="Crie uma nova senha" backToLogin>
      {tokenInvalid || !token ? (
        <div role="alert" className="flex flex-col gap-4">
          <p className="font-semibold text-text-base">
            {token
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
          />
          <button
            type="submit"
            disabled={confirm.isPending}
            className="w-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-white h-16 rounded-xl font-bold text-lg"
          >
            Salvar nova senha
          </button>
        </form>
      )}
    </AuthPageShell>
  )
}
