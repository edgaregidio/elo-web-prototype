import { useOutletContext, useParams } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { Combobox, PICKER_PAGE_SIZE } from '../../../components/common/Combobox'
import { Switch } from '../../../components/common/Switch'
import {
  getEstablishment,
  listEstablishments,
} from '../../../features/establishments/api/establishments-api'
import { usePermission } from '../../../features/auth/hooks/use-permission'
import { useAuth } from '../../../features/auth/context/use-auth'
import { EmailVerifiedBadge } from '../../../features/auth/components/EmailVerifiedBadge'
import { emailHelpText } from '../../../features/users/user-errors'
import { PendingEmailNotice } from '../../../features/users/components/PendingEmailNotice'
import { CancelPendingEmailChange } from '../../../features/users/components/CancelPendingEmailChange'
import { ConvertUserButton } from '../../../features/users/components/ConvertUserButton'
import { operatorEstablishmentId } from '../user-page-utils'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Dados do usuário": nome, e-mail, telefone, parceiro, acesso ao
 * aplicativo, conta interna Pagana e status — mais o botão Salvar. A seção
 * "Perfil de Acesso" (Tarefa 6), o campo de senha e o bloco de ações de senha
 * (Tarefa 5) ainda não existem nesta aba nem em nenhuma outra: a Tarefa 4 só
 * estabelece a casca.
 */
export function UserDadosTab() {
  const {
    isEditing,
    canManageMasterData,
    isEditingSelf,
    form,
    setForm,
    hasFieldError,
    inputClassName,
    userQuery,
    userEstablishmentName,
    emailEditable,
    emailServerError,
    setEmailServerError,
    currentVersion,
    beforeCancelledPendingEmail,
    isCurrentUserPagana,
    saving,
    operatorScopeUnknown,
    generating,
    handleSubmitDados,
  } = useOutletContext<UserOutletContext>()

  // Hoje sempre `false` (GAV Central não cria/edita usuário por este
  // formulário); mantido local, igual à casca, para não pré-inventar estado.
  const isGavCentral = false
  const { user: currentUser } = usePermission()
  const { user: sessionUser } = useAuth()
  // O id da URL (como a casca usa para a query do detalhe): a releitura do
  // 409 de versão do "Cancelar troca" invalida a MESMA chave.
  const { userId } = useParams()

  return (
    <form id="user-dados-form" noValidate onSubmit={handleSubmitDados} className="space-y-6">
      <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h2 className="mb-6 text-lg font-semibold uppercase tracking-tighter text-text-base">
          Dados do Usuário
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-bold text-text-base">
              Parceiro{' '}
              {isGavCentral && (
                <span className="text-xs font-normal text-text-muted">(GAV Central - Global)</span>
              )}
            </label>

            {!canManageMasterData || (isEditingSelf && !canManageMasterData) ? (
              <input
                type="text"
                readOnly
                disabled
                value={
                  userEstablishmentName ??
                  currentUser?.establishment?.name ??
                  (operatorEstablishmentId(currentUser)
                    ? `Estabelecimento do operador (${operatorEstablishmentId(currentUser)!.slice(0, 8)})`
                    : 'GAV Central / Própria empresa')
                }
                className="h-12 w-full rounded-xl border border-border/50 bg-input/40 px-4 text-sm font-bold text-text-muted cursor-not-allowed"
              />
            ) : isGavCentral ? (
              <input
                type="text"
                readOnly
                disabled
                value="GAV Central (Todas as empresas)"
                className="h-12 w-full rounded-xl border border-border/50 bg-input/40 px-4 text-sm font-bold text-text-muted cursor-not-allowed"
              />
            ) : (
              <Combobox
                namespace="user-form-establishment"
                value={form.partnerId || null}
                onChange={(value) => setForm((prev) => ({ ...prev, partnerId: value ?? '' }))}
                fetchOptions={(search) =>
                  listEstablishments({ search: search || undefined, limit: PICKER_PAGE_SIZE })
                }
                fetchById={getEstablishment}
                getId={(partner) => partner.id}
                getLabel={(partner) => partner.name}
                placeholder="Buscar parceiro..."
                hasError={hasFieldError('partnerId')}
              />
            )}
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold text-text-base">Nome</label>

            <input
              value={form.name}
              onChange={(e) => {
                const name = e.target.value
                setForm((prev) => ({ ...prev, name }))
              }}
              className={inputClassName('name')}
              placeholder="Digite o nome"
            />
          </div>

          <div>
            <label htmlFor="user-email" className="mb-2 block text-sm font-bold text-text-base">
              E-mail
            </label>

            <input
              id="user-email"
              // `type="text"` de propósito (como o `EmailField` do login): o
              // `type="email"` do Chrome grava o domínio com acento em
              // punycode, e a pessoa não entraria digitando o endereço.
              type="text"
              inputMode="email"
              disabled={!emailEditable}
              readOnly={!emailEditable}
              aria-readonly={!emailEditable}
              aria-invalid={hasFieldError('email')}
              aria-describedby="user-email-help"
              value={form.email}
              onChange={(e) => {
                const email = e.target.value
                setForm((prev) => ({ ...prev, email }))
                setEmailServerError(null)
              }}
              className={inputClassName('email')}
              placeholder="Digite o e-mail"
            />
            <p id="user-email-help" className="mt-1 text-xs text-text-muted">
              {emailHelpText({
                editing: isEditing,
                loadedEmail: userQuery.data?.email,
                active: form.isActive,
              })}
            </p>
            {emailServerError && (
              <p role="alert" className="mt-1 text-sm font-semibold text-red-500">
                {emailServerError}
              </p>
            )}
            {/* PP-248: o estado do e-mail SALVO (o da resposta), não do campo. */}
            {isEditing && userQuery.data && (
              <div className="mt-2">
                <EmailVerifiedBadge
                  email={userQuery.data.email}
                  // Com a validação desligada no ambiente (o `/auth/me` de
                  // quem administra diz), ninguém é validado: sem selo.
                  emailVerified={
                    sessionUser?.emailVerificationEnabled ? userQuery.data.emailVerified : undefined
                  }
                />
              </div>
            )}
          </div>

          {isEditing && userQuery.data?.pendingEmail && (
            <div className="md:col-span-2">
              <PendingEmailNotice
                pendingEmail={userQuery.data.pendingEmail}
                hasCurrentEmail={Boolean(userQuery.data.email?.trim())}
                inactive={userQuery.data.active === false}
                action={
                  // PP-250: retirar a troca. Só com um e-mail atual: sem ele,
                  // não há o que "continuar valendo".
                  userId && userQuery.data.email?.trim() ? (
                    <CancelPendingEmailChange
                      userId={userId}
                      pendingEmail={userQuery.data.pendingEmail}
                      version={currentVersion}
                      inactive={userQuery.data.active === false}
                      onBeforeApply={beforeCancelledPendingEmail}
                    />
                  ) : undefined
                }
              />
            </div>
          )}
          <div>
            <label htmlFor="user-phone" className="mb-2 block text-sm font-bold text-text-base">
              Telefone
            </label>
            <input
              id="user-phone"
              type="tel"
              placeholder="+55 11 99999-9999"
              value={form.phone}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, phone: event.target.value }))
              }
              className="h-12 w-full rounded-xl border border-border bg-input px-4"
            />
          </div>
          <Switch
            label="Alternar acesso ao aplicativo"
            checked={form.appAccessEnabled}
            disabled={isEditing && userQuery.data?.appAccessEnabled === undefined}
            onChange={(value) => setForm((previous) => ({ ...previous, appAccessEnabled: value }))}
          />
          {isEditing && !emailEditable && (
            <p className="text-sm text-text-muted">
              O e-mail cadastrado não pode ser alterado nesta tela.
            </p>
          )}

          {isCurrentUserPagana && (
            <div className="flex items-center justify-between rounded-xl border border-border bg-input/40 p-4 md:col-span-2">
              <div>
                <p className="text-sm font-bold text-text-base">Conta Interna Pagana</p>
                <p className="text-xs text-text-muted">
                  Marca este usuário como operador interno Pagana com privilégios adicionais.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, isPagana: !prev.isPagana }))}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-300 cursor-pointer ${
                  form.isPagana ? 'bg-primary' : 'bg-border'
                }`}
              >
                <span
                  className={`flex h-5 w-5 transform items-center justify-center rounded-full bg-white shadow-md transition-transform duration-300 ${
                    form.isPagana ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}
        </div>
      </div>

      {isEditing && (
        <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">
                  Status do Usuário
                </h2>
                <span
                  className={`rounded-lg px-3 py-1 text-[10px] font-semibold uppercase ${
                    form.isActive ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                  }`}
                >
                  {form.isActive ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-text-muted">
                Ative ou desative o acesso deste usuário ao sistema.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, isActive: !prev.isActive }))}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors duration-300 cursor-pointer focus:outline-none ${
                form.isActive ? 'bg-primary' : 'bg-border'
              }`}
            >
              <span
                className={`flex h-6 w-6 transform items-center justify-center rounded-full bg-white text-slate-800 shadow-md transition-transform duration-300 ${
                  form.isActive ? 'translate-x-7' : 'translate-x-1'
                }`}
              >
                {form.isActive ? (
                  <Check size={14} className="text-primary stroke-[3]" />
                ) : (
                  <X size={12} className="text-text-muted stroke-[2.5]" />
                )}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* PP-378 (main): converter a conta entre GAV e parceiro, depois dos
          dados e antes do Salvar — onde a tela única da main o pôs. */}
      {isEditing && userQuery.data && (
        <ConvertUserButton key={`convert-${userQuery.data.id}`} user={userQuery.data} />
      )}

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={(isEditing && !userQuery.data) || operatorScopeUnknown || generating || saving}
          className="flex cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-8 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
        >
          Salvar
        </button>
      </div>
    </form>
  )
}
