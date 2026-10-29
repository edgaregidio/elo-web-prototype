import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/@core/PageHeader'
import { PARTNER_HOME } from '../features/auth/permissions/first-allowed-route'
import { usePartnerArea } from '../features/auth/permissions/use-partner-area'
import { notify } from '../components/@core/CustomToast'
import { FormError } from '../features/auth/components/form'
import { EmailVerifiedBadge } from '../features/auth/components/EmailVerifiedBadge'
import { ResendEmailVerificationButton } from '../features/auth/components/ResendEmailVerificationButton'
import { PhoneForm } from '../features/account-settings/components/PhoneForm'
import { AppearanceSection } from '../features/account-settings/components/AppearanceSection'
import { AvatarUpload } from '../features/account-settings/components/AvatarUpload'
import { PendingEmailNotice } from '../features/users/components/PendingEmailNotice'
import { useAuth } from '../features/auth/context/use-auth'
import { usePasswordMutation } from '../features/auth/hooks/use-password-mutation'
import {
  PASSWORD_MESSAGES,
  SessionEndedError,
  classifyPasswordChangeError,
  validateNewPassword,
} from '../features/auth/password-rules'

const inputClass =
  'w-full rounded-2xl border border-border bg-page px-4 py-3 text-text-base font-semibold outline-none focus:border-primary'

/** Troca voluntária da própria senha (PP-45). Todo perfil tem acesso. */
export function AccountPage() {
  const { changeOwnPassword, noActiveMembership, user } = useAuth()
  const partnerArea = usePartnerArea()
  // O reenvio só com a validação ligada no ambiente: desligada, a API responde
  // 202 sem mandar nada, e a tela diria "Link enviado".
  const resendAction = user?.emailVerificationEnabled ? <ResendEmailVerificationButton /> : null
  const email = user?.email?.trim() || null
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)

  const change = usePasswordMutation(changeOwnPassword, {
    onSuccess: () => {
      notify.success('Senha alterada')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    },
    onError: (error) => {
      const failure = classifyPasswordChangeError(error)
      switch (failure.kind) {
        case 'field':
          setFieldError(failure.message)
          break
        case 'currentInvalid':
          setFieldError(PASSWORD_MESSAGES.currentInvalid)
          break
        case 'alreadyChanged':
          // O provider já encerrou a sessão e deixou o aviso no login.
          break
        case 'sessionEnded':
          // `SessionEndedError`: o provider já encerrou a sessão. Um 401 que
          // não passou por ele (a sessão segue guardada): a tela avisa.
          if (!(error instanceof SessionEndedError)) {
            notify.error('Alterar senha', 'Não foi possível confirmar sua sessão. Tente de novo.')
          }
          break
        default:
          // Rede, 5xx, `code` desconhecido fora de 401: a sessão segue, e o
          // operador precisa saber que não deu certo.
          notify.error(
            'Alterar senha',
            'Não foi possível alterar a senha. Tente novamente em instantes.',
          )
      }
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!currentPassword) {
      setFieldError(PASSWORD_MESSAGES.currentRequired)
      return
    }
    const localError = validateNewPassword({
      newPassword,
      confirmPassword,
      isSameAsCurrent: (password) => password === currentPassword,
    })
    if (localError) {
      setFieldError(localError)
      return
    }
    setFieldError(null)
    change.submit({ currentPassword, newPassword, confirmPassword })
  }

  return (
    <div className="flex flex-col gap-8 max-w-xl">
      {/* Sem vínculo não há para onde a trilha levar: "Início" vira texto. */}
      <PageHeader
        breadcrumb={[
          {
            label: 'Início',
            to: noActiveMembership ? undefined : partnerArea ? PARTNER_HOME : '/',
          },
          { label: 'Minha conta' },
        ]}
        title="Minha conta"
      />
      {/* Ordem da página: senha, e-mail validado, telefone, foto, aparência (PP-748/PP-749). */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-border bg-card p-8 shadow-sm flex flex-col gap-5"
      >
        <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
          Alterar senha
        </h2>
        <label htmlFor="account-current" className="text-sm font-bold text-text-muted">
          Senha atual
        </label>
        <input
          id="account-current"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className={inputClass}
        />
        <label htmlFor="account-new" className="text-sm font-bold text-text-muted">
          Nova senha
        </label>
        <input
          id="account-new"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className={inputClass}
        />
        <label htmlFor="account-confirm" className="text-sm font-bold text-text-muted">
          Confirmar nova senha
        </label>
        <input
          id="account-confirm"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className={inputClass}
        />
        <FormError message={fieldError} />
        <button
          type="submit"
          disabled={change.isPending}
          className="self-end cursor-pointer bg-primary hover:bg-primary-hover disabled:opacity-60 text-white px-8 py-3 rounded-2xl font-bold"
        >
          Alterar senha
        </button>
      </form>
      {/* PP-248: o e-mail da conta e se ele foi validado. PP-250: só leitura —
          o e-mail é a credencial, e só um administrador o troca (a API recusa
          a troca pela própria conta: EMAIL_CHANGE_NOT_SELF_SERVICE). */}
      <section
        aria-labelledby="account-email-title"
        className="rounded-3xl border border-border bg-card p-8 shadow-sm flex flex-col gap-3"
      >
        <h2
          id="account-email-title"
          className="text-lg font-black uppercase tracking-tighter text-text-base"
        >
          E-mail
        </h2>
        {email ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="break-all font-semibold text-text-base">{email}</span>
              <EmailVerifiedBadge
                email={email}
                // Com a validação desligada no ambiente, ninguém é validado: sem selo.
                emailVerified={user?.emailVerificationEnabled ? user.emailVerified : undefined}
              />
            </div>
            <p className="text-sm font-medium text-text-muted">
              É o e-mail que você usa para entrar. Para trocá-lo, peça a um administrador.
            </p>
            <PendingEmailNotice pendingEmail={user?.pendingEmail} self action={resendAction} />
          </>
        ) : user?.pendingEmail?.trim() ? (
          // Sem e-mail atual, mas com um endereço esperando confirmação (a API
          // aceita a pendência numa conta legada sem e-mail): é o cadastro do
          // primeiro, e o reenvio do link fica aqui também.
          <PendingEmailNotice
            pendingEmail={user.pendingEmail}
            self
            hasCurrentEmail={false}
            action={resendAction}
          />
        ) : (
          <p className="text-sm font-medium text-text-muted">
            Nenhum e-mail cadastrado. Peça a um administrador para cadastrar o seu e-mail.
          </p>
        )}
      </section>
      {/* `key`: o campo recomeça do telefone salvo quando o perfil é relido. */}
      <PhoneForm key={user?.phone ?? 'sem-telefone'} />
      <AvatarUpload />
      <AppearanceSection />
      {/* Sem vínculo, o layout vem sem menu: a própria página dá o caminho de
          volta (para a tela que explica a falta de vínculo). */}
      {noActiveMembership && (
        <Link
          to="/"
          className="block text-center text-sm font-bold text-text-muted hover:text-primary"
        >
          Voltar
        </Link>
      )}
    </div>
  )
}
