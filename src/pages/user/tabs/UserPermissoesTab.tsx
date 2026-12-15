import { useOutletContext } from 'react-router-dom'
import { ProfilePicker } from '../../../features/profiles/components/ProfilePicker'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Permissões": o `ProfilePicker` (perfil de acesso; substituiu o grid de
 * `RoleCard` no PP-367) — mais, na EDIÇÃO, um botão "Salvar" próprio
 * (`handleSubmitPermissoes`, `UserPage.tsx`), que manda um PATCH só com
 * `roleId`. Na CRIAÇÃO não há Salvar aqui: o perfil vai junto do `POST /users`
 * que a aba "Dados do usuário" dispara (`handleSubmitDados`) — esta aba, nesse
 * caso, só deixa escolher o perfil.
 *
 * Desde o PP-367 o perfil governa o usuário: não há ação separada de aplicar
 * as concessões do perfil.
 */
export function UserPermissoesTab() {
  const {
    isEditing,
    isEditingSelf,
    isCurrentUserPagana,
    rolesQuery,
    savedRoleId,
    currentProfile,
    form,
    setForm,
    saving,
    handleSubmitPermissoes,
  } = useOutletContext<UserOutletContext>()

  return (
    <form
      id="user-permissoes-form"
      noValidate
      onSubmit={isEditing ? handleSubmitPermissoes : (event) => event.preventDefault()}
      className="space-y-6"
    >
      <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h2 className="mb-6 text-lg font-semibold uppercase tracking-tighter text-text-base">
          Perfil de Acesso
        </h2>
        {rolesQuery.isPending && (
          <p className="text-sm font-bold text-text-muted">Carregando perfis...</p>
        )}
        {rolesQuery.isError && (
          <p className="text-sm font-bold text-red-500">Não foi possível carregar os perfis.</p>
        )}
        {rolesQuery.isSuccess && (
          <ProfilePicker
            profiles={rolesQuery.data}
            kind="partner"
            value={form.roleId}
            onChange={(next) => setForm((prev) => ({ ...prev, roleId: next }))}
            isPagana={isCurrentUserPagana}
            currentRoleId={isEditing ? savedRoleId || undefined : undefined}
            currentProfile={currentProfile}
            disabled={isEditingSelf || saving}
          />
        )}
      </div>
      {isEditingSelf && (
        <p>O próprio perfil e suas concessões não podem ser alterados nesta tela.</p>
      )}
      {isEditing && !isEditingSelf && (
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-8 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
          >
            Salvar
          </button>
        </div>
      )}
    </form>
  )
}
