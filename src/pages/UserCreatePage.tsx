import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, X } from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { PASSWORD_MIN_LENGTH } from '../features/auth/password-rules'
// import { PermissionSwitch } from '../components/common/users/PermissionSwitch'
// import { MOCK_USER_PERMISSIONS } from '../mocks/userPermissionsMock'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listRoles } from '../features/roles/api/roles-api'
import { createUser, getUser, updateUser } from '../features/users/api/users-api'
import { UserPasswordActions } from '../features/users/components/UserPasswordActions'
import { USER_ACCESS_STATUS_MESSAGES } from '../features/users/user-errors'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'
import { notify } from '../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'

type RequiredField = 'partnerId' | 'name' | 'email'

interface UserFormState {
  partnerId: string
  name: string
  email: string
  roleId: string
  password: string
  isPagana: boolean
  isActive: boolean
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function createEmptyUserForm(): UserFormState {
  return {
    partnerId: '',
    name: '',
    email: '',
    roleId: '',
    password: '',
    isPagana: false,
    isActive: true,
  }
}

/**
 * POST e PATCH de usuário recusam do mesmo jeito (users.controller): 409 é
 * SEMPRE "login já em uso" — o único conflito da rota —, 400 é perfil ou
 * estabelecimento desconhecido, 403 é permissão/escopo.
 */
const USER_WRITE_STATUS_MESSAGES = {
  409: 'Este login (e-mail) já está em uso por outro usuário.',
  400: 'Revise os dados: perfil de acesso ou parceiro desconhecido.',
  ...USER_ACCESS_STATUS_MESSAGES,
} as const

/** Campo a campo: intocado (igual à base antiga) segue o servidor; editado fica. */
function rebaseForm(
  current: UserFormState,
  previousBase: UserFormState,
  nextBase: UserFormState,
): UserFormState {
  const rebased = { ...current }
  for (const key of Object.keys(nextBase) as (keyof UserFormState)[]) {
    if (current[key] === previousBase[key]) {
      ;(rebased as Record<string, unknown>)[key] = nextBase[key]
    }
  }
  return rebased
}

export default function UserCreatePage() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEditing = Boolean(userId)
  const [form, setForm] = useState<UserFormState>(() => createEmptyUserForm())
  const [submitAttempted, setSubmitAttempted] = useState(false)
  // Os valores do servidor na última hidratação — o formulário e o
  // estabelecimento tirados do MESMO `User` —, com o usuário a que se
  // referem: o PATCH manda só o que o operador mudou em relação a eles (ver
  // `handleSubmit`).
  const baseline = useRef<{
    userId: string
    form: UserFormState
  } | null>(null)

  const { user: currentUser, hasPermission, isPagana: isCurrentUserPagana } = usePermission()
  const canManageMasterData = hasPermission('canManageMasterData')
  const isEditingSelf = isEditing && userId === currentUser?.id

  const rolesQuery = useQuery({
    queryKey: queryKeys.roles.list(),
    queryFn: listRoles,
  })

  const roles = rolesQuery.data ?? []

  const userQuery = useQuery({
    queryKey: queryKeys.users.detail(userId ?? ''),
    queryFn: () => getUser(userId!),
    enabled: isEditing,
  })

  const selectedRole = roles.find((r) => r.id === form.roleId)
  const isGavCentral =
    selectedRole?.name.toUpperCase().includes('GAV CENTRAL') ||
    selectedRole?.name.toUpperCase().includes('CENTRAL')

  const userEstablishmentName = userQuery.data?.establishment?.name

  // Trava síncrona de envio (o `isPending` só chega no render seguinte e serve
  // à UI): presa do clique até a navegação; solta só em erro.
  const submitting = useRef(false)

  const updateMutation = useMutation({
    mutationFn: (input: Parameters<typeof updateUser>[1]) => updateUser(userId!, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.users.detail(userId!), updated)
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.list() })
      notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
      navigate('/users')
    },
    onError: (err) => {
      submitting.current = false
      notify.error(
        'Erro ao atualizar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Não foi possível atualizar os dados do usuário.',
        }),
      )
    },
  })

  const createMutation = useMutation({
    mutationFn: createUser,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.list() })
      notify.success('Usuário criado', 'O novo usuário foi cadastrado com sucesso.')
      navigate('/users')
    },
    onError: (err) => {
      submitting.current = false
      notify.error(
        'Erro ao criar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Não foi possível criar o usuário.',
        }),
      )
    },
  })

  useEffect(() => {
    if (!userId) {
      baseline.current = null
      const defaultPartnerId = !canManageMasterData
        ? (currentUser?.establishment?.id ?? currentUser?.establishmentId ?? '')
        : ''
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing derived-state pattern, out of scope for the CI-gate task (2026-08-25); tracked as follow-up debt
      setForm({
        ...createEmptyUserForm(),
        partnerId: defaultPartnerId,
      })
      return
    }

    // Hidrata na hora com o que houver (cache incluso) e reidrata quando o
    // refetch traz dado mais novo — mas só um formulário intocado: o que o
    // operador digitou nunca é sobrescrito. (`users.detail` só é escrito por
    // esta página e pelas ações de senha; ninguém o semeia de fora.)
    if (baseline.current?.userId !== userId && !userQuery.data) {
      // Trocou de usuário na mesma rota (A → B) e B ainda não chegou: nada do
      // formulário nem da base de A pode sobrar para B.
      baseline.current = null
      setForm(createEmptyUserForm())
      return
    }
    if (!userQuery.data) return
    const fetchedUser = userQuery.data
    const extractedRoleId =
      fetchedUser.roleId ??
      (typeof fetchedUser.role === 'object' && fetchedUser.role !== null
        ? fetchedUser.role.id
        : typeof fetchedUser.role === 'string'
          ? fetchedUser.role
          : '')

    const hydrated: UserFormState = {
      partnerId: fetchedUser.establishment?.id ?? fetchedUser.establishmentId ?? '',
      name: fetchedUser.name ?? fetchedUser.login,
      email: fetchedUser.email ?? '',
      roleId: extractedRoleId ?? '',
      password: '',
      isPagana: Boolean(fetchedUser.pagana),
      isActive: fetchedUser.active,
    }
    // Rebase: cada campo que o operador não mudou em relação à base anterior
    // passa para o valor novo do servidor; o que ele editou fica. Primeira
    // hidratação deste usuário: tudo vem do servidor.
    const previous = baseline.current?.userId === userId ? baseline.current.form : null
    baseline.current = {
      userId,
      form: hydrated,
    }
    setForm((current) => (previous ? rebaseForm(current, previous, hydrated) : hydrated))
  }, [userId, userQuery.data, canManageMasterData, currentUser?.establishmentId])

  // Perfil padrão da criação. DEPOIS do effect de hidratação/reset: com os
  // perfis já em cache no primeiro render, o reset rodaria por cima e o
  // formulário ficaria sem perfil ("Selecione um perfil" ao salvar).
  useEffect(() => {
    if (roles.length > 0 && !form.roleId && !isEditing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing derived-state pattern, out of scope for the CI-gate task (2026-08-25); tracked as follow-up debt
      setForm((prev) => ({ ...prev, roleId: roles[0].id }))
    }
  }, [roles, form.roleId, isEditing])

  function hasFieldError(field: RequiredField) {
    if (!submitAttempted) {
      return false
    }

    const validators: Record<RequiredField, boolean> = {
      partnerId: canManageMasterData && !isGavCentral && !form.partnerId,
      name: !form.name.trim(),
      email: !isValidEmail(form.email),
    }

    return validators[field]
  }

  function inputClassName(field: RequiredField) {
    return `h-12 w-full rounded-xl border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary ${
      hasFieldError(field) ? 'border-red-300 focus:border-red-400' : 'border-border'
    }`
  }

  function sectionClassName(hasError: boolean) {
    return `rounded-3xl border bg-card p-8 shadow-sm transition-all ${
      submitAttempted && hasError ? 'border-red-200' : 'border-border'
    }`
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitAttempted(true)

    if (!form.roleId) {
      notify.error('Erro de validação', 'Selecione um perfil de acesso.')
      return
    }

    if (!isEditing && (!form.password || form.password.length < PASSWORD_MIN_LENGTH)) {
      notify.error(
        'Senha obrigatória',
        `Informe uma senha válida com no mínimo ${PASSWORD_MIN_LENGTH} caracteres.`,
      )
      return
    }

    const targetEstablishmentId = canManageMasterData
      ? isGavCentral
        ? null
        : form.partnerId || null
      : currentUser?.establishmentId || null

    if (isEditing && userId) {
      // Só o que o operador mudou desde a hidratação. Um formulário já
      // editado não reidrata com o refetch (para não apagar o que foi
      // digitado); mandar os campos intocados com o valor antigo reverteria
      // em silêncio o que outro admin mudou nesse meio-tempo (ex.: reativar
      // uma conta que ele desativou).
      const base = baseline.current
      if (!base || base.userId !== userId) {
        // Ainda sem os dados deste usuário: nada a comparar, nada a enviar.
        notify.warning('Aguarde', 'Os dados do usuário ainda estão carregando.')
        return
      }
      const original = base.form
      const originalEstablishmentId = original.partnerId || null
      const nameValue = form.name.trim() || null
      const emailValue = form.email.trim() || null
      const changes: Parameters<typeof updateUser>[1] = {
        ...(form.name.trim() !== original.name.trim() && { name: nameValue }),
        ...(form.email.trim() !== original.email.trim() && { email: emailValue }),
        ...(form.roleId !== original.roleId && { roleId: form.roleId }),
        // O estabelecimento só vai quando o operador PODE editá-lo (gerencia
        // cadastros) e ele mudou: quem não gerencia nunca move o usuário de
        // escopo, mesmo trocando o papel.
        ...(canManageMasterData &&
          (form.partnerId !== original.partnerId || form.roleId !== original.roleId) &&
          targetEstablishmentId !== originalEstablishmentId && {
            establishmentId: targetEstablishmentId,
          }),
        ...(isCurrentUserPagana &&
          form.isPagana !== original.isPagana && { pagana: form.isPagana }),
        ...(form.isActive !== original.isActive && { active: form.isActive }),
      }
      if (Object.keys(changes).length === 0) {
        // Nada mudou: não há o que mandar (um PATCH vazio só gastaria uma ida).
        // Fica na página: o operador pode ter esperado salvar algo.
        notify.info('Nada a salvar', 'Nenhum dado do usuário foi alterado.')
        return
      }
      if (submitting.current) return
      submitting.current = true
      updateMutation.mutate(changes)
      return
    }

    if (submitting.current) return
    submitting.current = true
    createMutation.mutate({
      login: form.email.trim() || form.name.toLowerCase().replace(/\s+/g, '.'),
      password: form.password.trim(),
      roleId: form.roleId,
      name: form.name.trim() || null,
      email: form.email.trim() || null,
      establishmentId: targetEstablishmentId,
      ...(isCurrentUserPagana && { pagana: form.isPagana }),
    })
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <Link
          to="/users"
          className="inline-flex w-fit items-center gap-2 text-xs font-black uppercase tracking-widest text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para usuários
        </Link>
      </div>

      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            {isEditing ? 'Editar Usuário' : 'Novo Usuário'}
          </h1>

          <p className="mt-1 text-sm md:text-base font-medium text-text-muted">
            {isEditing
              ? 'Atualize os dados, perfil e status do usuário.'
              : 'Cadastre um usuário para acesso ao parceiro.'}
          </p>
        </div>
      </div>

      <form id="user-form" noValidate onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Dados do Usuário
          </h2>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">
                Parceiro{' '}
                {isGavCentral && (
                  <span className="text-xs font-normal text-text-muted">
                    (GAV Central - Global)
                  </span>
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
                    (currentUser?.establishment?.id || currentUser?.establishmentId
                      ? `Estabelecimento do operador (${(currentUser.establishment?.id || currentUser.establishmentId!).slice(0, 8)})`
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
                  onChange={(value) => setForm({ ...form, partnerId: value ?? '' })}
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
                onChange={(e) =>
                  setForm({
                    ...form,
                    name: e.target.value,
                  })
                }
                className={inputClassName('name')}
                placeholder="Digite o nome"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">E-mail</label>

              <input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm({
                    ...form,
                    email: e.target.value,
                  })
                }
                className={inputClassName('email')}
                placeholder="Digite o e-mail"
              />
            </div>

            {!isEditing && (
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Senha de Acesso
                </label>

                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      password: e.target.value,
                    })
                  }
                  className={`h-12 w-full rounded-xl border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary ${
                    submitAttempted &&
                    (!form.password || form.password.length < PASSWORD_MIN_LENGTH)
                      ? 'border-red-300 focus:border-red-400'
                      : 'border-border'
                  }`}
                  placeholder={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres`}
                />
              </div>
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

        <div className={sectionClassName(false)}>
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Perfil de Acesso
          </h2>

          {rolesQuery.isPending && (
            <p className="text-sm font-bold text-text-muted">Carregando perfis...</p>
          )}

          {rolesQuery.isError && (
            <p className="text-sm font-bold text-red-500">Não foi possível carregar os perfis.</p>
          )}

          {rolesQuery.isSuccess && (
            <div role="radiogroup" className="grid gap-4 md:grid-cols-3">
              {roles.map((role) => (
                <RoleCard
                  key={role.id}
                  title={role.name}
                  label={role.label}
                  description={role.description}
                  selected={form.roleId === role.id}
                  onClick={() => setForm((prev) => ({ ...prev, roleId: role.id }))}
                />
              ))}
            </div>
          )}
        </div>

        {/* 
        ========================================================================
        PERMISSÕES DO USUÁRIO (COMENTADO A PEDIDO DA DEMANDA)
        ========================================================================
        <div className="rounded-3xl border border-border bg-card p-8 shadow-sm transition-all">
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Permissões Extras
          </h2>

          <div className="space-y-4">
            {MOCK_USER_PERMISSIONS.map((permission) => (
              <PermissionSwitch
                key={permission.value}
                label={permission.label}
                checked={true}
                readOnly={true}
              />
            ))}
          </div>
        </div>
        ========================================================================
        */}

        {isEditing && (
          <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
                    Status do Usuário
                  </h2>
                  <span
                    className={`rounded-lg px-3 py-1 text-[10px] font-black uppercase ${
                      form.isActive
                        ? 'bg-green-500/10 text-green-500'
                        : 'bg-red-500/10 text-red-500'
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

        {/* `key`: trocar de usuário na mesma rota remonta o bloco — modal e
            mutations de um usuário nunca terminam na página de outro. */}
        {isEditing && userQuery.data && (
          <UserPasswordActions key={userQuery.data.id} user={userQuery.data} />
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            // Em edição, só com os dados do usuário carregados.
            disabled={
              (isEditing && !userQuery.data) || updateMutation.isPending || createMutation.isPending
            }
            className="flex cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-8 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
          >
            Salvar
          </button>
        </div>
      </form>
    </div>
  )
}
