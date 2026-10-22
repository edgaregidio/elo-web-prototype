import { useOutletContext } from 'react-router-dom'
import { RoleCard } from '../../../components/common/users/RoleCard'
import type { UserOutletContext } from '../UserPage'

/**
 * Aba "Permissões": o `RoleCard` (perfil de acesso), movido da antiga tela
 * única — mais, na EDIÇÃO, um botão "Salvar" próprio (`handleSubmitPermissoes`,
 * `UserPage.tsx`), que manda um PATCH só com `roleId`. Na CRIAÇÃO não há
 * Salvar aqui: o perfil vai junto do `POST /users` que a aba "Dados do
 * usuário" dispara (`handleSubmitDados`) — esta aba, nesse caso, só deixa
 * escolher o `RoleCard`.
 *
 * O bloco "Aplicar permissões do perfil" (concessões) NÃO está aqui: ele
 * saiu da casca na Tarefa 4 e volta, como `UserConcessoesTab`, na Tarefa 7.
 */
export function UserPermissoesTab() {
  const { isEditing, isEditingSelf, rolesQuery, roles, form, setForm, saving, handleSubmitPermissoes } =
    useOutletContext<UserOutletContext>()

  return (
    <form
      id="user-permissoes-form"
      noValidate
      onSubmit={isEditing ? handleSubmitPermissoes : (event) => event.preventDefault()}
      className="space-y-6"
    >
      <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">Perfil de Acesso</h2>
        {rolesQuery.isPending && <p className="text-sm font-bold text-text-muted">Carregando perfis...</p>}
        {rolesQuery.isError && <p className="text-sm font-bold text-red-500">Não foi possível carregar os perfis.</p>}
        {rolesQuery.isSuccess && (
          <div role="radiogroup" className="grid gap-4 md:grid-cols-3">
            {roles.map((role) => (
              <RoleCard
                key={role.id}
                title={role.name}
                label={role.label}
                description={role.description}
                selected={form.roleId === role.id}
                disabled={isEditingSelf || saving}
                onClick={() => setForm((prev) => ({ ...prev, roleId: role.id }))}
              />
            ))}
          </div>
        )}
      </div>
      {isEditingSelf && <p>O próprio perfil e suas concessões não podem ser alterados nesta tela.</p>}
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
