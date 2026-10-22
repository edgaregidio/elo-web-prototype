import { useOutletContext } from 'react-router-dom'
import { Copy, Sparkles } from 'lucide-react'
import { PasswordInput } from '../../../components/common/PasswordInput'
import { Switch } from '../../../components/common/Switch'
import { UserPasswordActions } from '../../../features/users/components/UserPasswordActions'
import { copySecret } from '../../../features/users/copy-secret'
import { PASSWORD_MIN_LENGTH } from '../../../features/auth/password-rules'
import { TEMPORARY_PASSWORD_TTL_LONG } from '../../../features/users/temporary-password'
import { createPasswordError } from '../user-page-utils'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Senha": na criação, o campo de senha (com Copiar/Gerar senha e o
 * Switch "Marcar como senha temporária"), copiado verbatim de
 * `UserCreatePage.tsx:758-845` (histórico, commit `3319637`) — mesmo
 * comportamento, variáveis lidas do `UserOutletContext`. Na edição, o bloco
 * "Senha e acesso" (`UserPasswordActions`), que já traz seu próprio aviso
 * para quem edita a própria conta (`isSelf`) — nada disso é reescrito aqui.
 */
export function UserSenhaTab() {
  const {
    isEditing,
    userQuery,
    password,
    setPassword,
    passwordVisible,
    setPasswordVisible,
    temporaryPassword,
    setTemporaryPassword,
    temporaryMinLength,
    generating,
    saving,
    handleGeneratePassword,
    generated,
    submitAttempted,
  } = useOutletContext<UserOutletContext>()

  if (isEditing) {
    if (!userQuery.data) return <p role="status">Carregando usuário...</p>
    return <UserPasswordActions key={userQuery.data.id} user={userQuery.data} />
  }

  return (
    <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
      <div className="md:col-span-2">
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="user-password" className="block text-sm font-bold text-text-base">
            Senha de Acesso
          </label>
          <div className="flex items-center gap-4">
            {password.value && (
              <button
                type="button"
                onClick={() =>
                  void copySecret(password.value, {
                    success: 'A senha foi copiada para a área de transferência.',
                    failure:
                      'Não foi possível copiar a senha. Copie manualmente antes de salvar.',
                  })
                }
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary hover:text-primary-hover transition-colors cursor-pointer"
              >
                <Copy size={14} />
                Copiar
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleGeneratePassword()}
              disabled={generating || saving}
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary hover:text-primary-hover transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Sparkles size={14} />
              {generating ? 'Gerando...' : 'Gerar senha'}
            </button>
          </div>
        </div>

        <div
          className={`flex items-center h-12 rounded-xl border bg-input px-4 transition-all ${
            submitAttempted &&
            createPasswordError(password.value, temporaryPassword, temporaryMinLength)
              ? 'border-red-300 focus-within:border-red-400'
              : 'border-border focus-within:border-primary'
          }`}
        >
          <PasswordInput
            id="user-password"
            autoComplete="new-password"
            visible={passwordVisible}
            onVisibleChange={setPasswordVisible}
            required
            value={password.value}
            // Travado enquanto gera (a resposta não passa por cima do
            // que fosse digitado) e enquanto cria.
            disabled={generating || saving}
            onChange={(e) => setPassword({ source: 'typed', value: e.target.value })}
            className="h-full w-full bg-transparent text-text-base outline-none placeholder:text-text-muted/50"
            placeholder={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres`}
          />
        </div>

        <div className="mt-3">
          <Switch
            checked={temporaryPassword}
            // Travado como o campo: a geração em voo marca "temporária"
            // ao chegar, e um clique no meio seria desfeito por ela.
            disabled={generating || saving}
            onChange={setTemporaryPassword}
            // Nome acessível curto e estável: o texto visível cresce
            // com `temporaryMinLength` (vem do servidor), o que faria
            // o nome computado do botão variar por ambiente.
            aria-label="Marcar como senha temporária"
            label={
              <span className="text-xs text-text-muted">
                <span className="font-bold text-text-base">
                  Marcar como senha temporária
                </span>{' '}
                — o usuário precisará trocá-la no primeiro acesso; vale por{' '}
                {TEMPORARY_PASSWORD_TTL_LONG} e precisa de pelo menos {temporaryMinLength}{' '}
                caracteres.
              </span>
            }
          />
        </div>
        {(temporaryPassword || generated) && (
          <p className="mt-2 text-xs font-bold text-amber-600">
            Copie a senha e entregue ao usuário antes de salvar: depois de criado, ela não é
            mostrada de novo.
          </p>
        )}
      </div>
    </div>
  )
}
