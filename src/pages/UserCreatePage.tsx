import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, X } from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
// import { PermissionSwitch } from '../components/common/users/PermissionSwitch'
// import { MOCK_USER_PERMISSIONS } from '../mocks/userPermissionsMock'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listRoles } from '../features/roles/api/roles-api'
import { isPartnerRole } from '../features/roles/types/role.types'
import { createUser, getUser, grantUserProfile, updateUser } from '../features/users/api/users-api'
import type { User } from '../features/users/types/user.types'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'
import { notify } from '../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'

type RequiredField = 'partnerId' | 'name' | 'email'

interface UserFormState {
  partnerId: string
  name: string
  email: string
  phone: string
  appAccessEnabled: boolean
  roleId: string
  password: string
  isActive: boolean
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function resolveRoleId(user: Pick<User, 'roleId' | 'role'> | undefined): string {
  if (!user) return ''
  return (
    user.roleId ||
    (typeof user.role === 'object' && user.role !== null
      ? user.role.id
      : typeof user.role === 'string'
        ? user.role
        : '')
  )
}

function createEmptyUserForm(): UserFormState {
  return {
    partnerId: '',
    name: '',
    email: '',
    phone: '',
    appAccessEnabled: true,
    roleId: '',
    password: '',
    isActive: true,
  }
}

const READ_ONLY_INPUT_CLASS =
  'h-12 w-full rounded-xl border border-border/50 bg-input/40 px-4 text-sm font-bold text-text-muted cursor-not-allowed'

const USER_WRITE_STATUS_MESSAGES = {
  409: 'Este login já está em uso por outro usuário.',
  400: 'Revise os dados: perfil de acesso ou parceiro desconhecido.',
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
} as const

const GRANT_FROM_PROFILE_STATUS_MESSAGES = {
  400: 'O perfil salvo não possui permissões válidas para aplicar.',
  403: 'Seu usuário não tem permissão para aplicar estas concessões neste escopo.',
  404: 'O usuário ou perfil salvo não está disponível.',
  409: 'As concessões do perfil não puderam ser aplicadas por um conflito de permissões.',
} as const

export default function UserCreatePage() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEditing = Boolean(userId)
  const [form, setForm] = useState<UserFormState>(() => createEmptyUserForm())
  const [submitAttempted, setSubmitAttempted] = useState(false)

  const { user: currentUser, hasPermission } = usePermission()
  const canManageMasterData = hasPermission('canManageMasterData')
  const isEditingSelf = isEditing && userId === currentUser?.id

  const rolesQuery = useQuery({
    queryKey: queryKeys.roles.list(),
    queryFn: listRoles,
  })

  // Este é deliberadamente o formulário de parceiro. Perfis GAV, vínculos e
  // Pagana pertencem à tela própria do PP-53, e não a condicionais aqui.
  const roles = useMemo(() => (rolesQuery.data ?? []).filter(isPartnerRole), [rolesQuery.data])

  const userQuery = useQuery({
    queryKey: queryKeys.users.detail(userId ?? ''),
    queryFn: () => getUser(userId!),
    enabled: isEditing,
  })

  const selectedRole = roles.find((r) => r.id === form.roleId)
  const savedRoleId = resolveRoleId(userQuery.data)
  const userEstablishmentName = userQuery.data?.establishment?.name
  const loadedEmail = userQuery.data?.email
  const canEditEmail = !isEditing || (loadedEmail !== undefined && !loadedEmail?.trim())
  const emailInvalid =
    canEditEmail && (!isEditing || form.email.trim() !== '') && !isValidEmail(form.email.trim())
  const fetchedRoleName =
    typeof userQuery.data?.role === 'object' && userQuery.data.role !== null
      ? userQuery.data.role.name
      : userQuery.data?.role
  const editingNonPartner = Boolean(
    isEditing && userQuery.data && fetchedRoleName && !isPartnerRole({ name: fetchedRoleName }),
  )
  const canEditPhone = !isEditing || userQuery.data?.phone !== undefined
  const canEditAppAccess = !isEditing || userQuery.data?.appAccessEnabled !== undefined
  const savedRole = roles.find((role) => role.id === savedRoleId)
  const savedRoleHasNoPermissions = savedRole?.permissions?.length === 0
  const isRoleChange = (roleId: string) => roleId !== savedRoleId
  const hasUnsavedRoleChange = isRoleChange(form.roleId)

  const updateMutation = useMutation({
    mutationFn: (input: Parameters<typeof updateUser>[1]) => updateUser(userId!, input),
    onSuccess: async (updated, input) => {
      const roleChanged = input.roleId !== undefined && isRoleChange(input.roleId)
      queryClient.setQueryData(queryKeys.users.detail(userId!), updated)
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.list() })
      if (roleChanged) {
        notify.warning(
          'Usuário atualizado',
          'O perfil foi salvo. As concessões do perfil devem ser aplicadas em uma ação separada.',
        )
        return
      }
      notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
      navigate('/users')
    },
    onError: (err) => {
      notify.error(
        'Erro ao atualizar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            ...USER_WRITE_STATUS_MESSAGES,
            409: 'Já existe outro usuário com os dados informados.',
          },
          fallback: 'Não foi possível atualizar os dados do usuário.',
        }),
      )
    },
  })

  const grantProfileMutation = useMutation({
    mutationFn: () => grantUserProfile(userId!, savedRoleId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId!) })
      notify.success(
        'Concessões aplicadas',
        'As concessões do perfil salvo foram aplicadas ao usuário.',
      )
    },
    onError: (err) => {
      notify.error(
        'Erro ao aplicar concessões',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_PREREQUISITE_MISSING:
              'Faltam permissões necessárias para aplicar as concessões deste perfil.',
          },
          byStatus: GRANT_FROM_PROFILE_STATUS_MESSAGES,
          fallback:
            'Os dados do usuário permanecem salvos, mas as concessões do perfil não foram aplicadas.',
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

  const isBusy =
    updateMutation.isPending || createMutation.isPending || grantProfileMutation.isPending

  useEffect(() => {
    if (roles.length > 0 && !form.roleId && !isEditing) {
      // Derived state; follow-up debt tracked outside this CI-gate task (2026-08-25).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm((prev) => ({ ...prev, roleId: roles[0].id }))
    }
  }, [roles, form.roleId, isEditing])

  useEffect(() => {
    if (!userId) {
      const defaultPartnerId = !canManageMasterData
        ? (currentUser?.establishment?.id ?? currentUser?.establishmentId ?? '')
        : ''
      // Derived state; follow-up debt tracked outside this CI-gate task (2026-08-25).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm({
        ...createEmptyUserForm(),
        partnerId: defaultPartnerId,
      })
      return
    }

    if (userQuery.data) {
      const fetchedUser = userQuery.data
      const extractedRoleId = resolveRoleId(fetchedUser)

      setForm({
        partnerId: fetchedUser.establishment?.id ?? fetchedUser.establishmentId ?? '',
        name: fetchedUser.name ?? fetchedUser.login,
        email: fetchedUser.email ?? '',
        phone: fetchedUser.phone ?? '',
        appAccessEnabled: fetchedUser.appAccessEnabled ?? true,
        roleId: extractedRoleId ?? '',
        password: '',
        isActive: fetchedUser.active,
      })
    }
  }, [
    userId,
    userQuery.data,
    canManageMasterData,
    currentUser?.establishment?.id,
    currentUser?.establishmentId,
  ])

  function hasFieldError(field: RequiredField) {
    if (!submitAttempted) {
      return false
    }

    const validators: Record<RequiredField, boolean> = {
      partnerId: canManageMasterData && !form.partnerId,
      name: !form.name.trim(),
      email: emailInvalid,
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
    if (isBusy) return
    setSubmitAttempted(true)

    if (!form.roleId) {
      notify.error('Erro de validação', 'Selecione um perfil de acesso.')
      return
    }

    if (!form.name.trim() || emailInvalid) {
      notify.error(
        'Erro de validação',
        emailInvalid ? 'Informe um e-mail válido.' : 'Informe um nome válido.',
      )
      return
    }

    if (canManageMasterData && !form.partnerId) {
      notify.error('Erro de validação', 'Selecione o parceiro do usuário.')
      return
    }

    if (!isEditing && (!form.password || form.password.length < 8)) {
      notify.error('Senha obrigatória', 'Informe uma senha válida com no mínimo 8 caracteres.')
      return
    }

    const targetEstablishmentId = canManageMasterData
      ? form.partnerId || null
      : (currentUser?.establishment?.id ?? currentUser?.establishmentId ?? null)

    if (!targetEstablishmentId) {
      notify.error('Erro de validação', 'Não foi possível determinar o parceiro do usuário.')
      return
    }

    if (isEditing && userId) {
      if (isEditingSelf && form.roleId !== savedRoleId) {
        notify.error('Alteração bloqueada', 'Não altere o próprio perfil de acesso nesta tela.')
        return
      }
      const isChangingSelfWithoutPermission = isEditingSelf && !canManageMasterData
      updateMutation.mutate({
        name: form.name.trim() || null,
        ...(canEditEmail && { email: form.email.trim() || null }),
        roleId: form.roleId,
        ...(!isChangingSelfWithoutPermission && { establishmentId: targetEstablishmentId }),
        ...(canEditPhone && { phone: form.phone.trim() || null }),
        ...(canEditAppAccess && { appAccessEnabled: form.appAccessEnabled }),
        active: form.isActive,
      })
      return
    }

    createMutation.mutate({
      login: form.email.trim() || form.name.toLowerCase().replace(/\s+/g, '.'),
      password: form.password.trim(),
      roleId: form.roleId,
      name: form.name.trim() || null,
      email: form.email.trim() || null,
      establishmentId: targetEstablishmentId,
      phone: form.phone.trim() || null,
      appAccessEnabled: form.appAccessEnabled,
    })
  }

  if (isEditing && userQuery.isPending) {
    return <main className="p-8 text-sm font-bold text-text-muted">Carregando usuário...</main>
  }

  if (isEditing && userQuery.isError) {
    return (
      <main className="p-8 text-sm font-bold text-red-500">
        Não foi possível carregar o usuário.
      </main>
    )
  }

  if (editingNonPartner) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 p-8">
        <h1 className="text-2xl font-black text-text-base">Usuário fora do escopo parceiro</h1>
        <p className="text-text-muted">
          Contas GAV e Pagana devem ser administradas pelo fluxo próprio de usuários centrais.
        </p>
        <Link to="/users" className="font-bold text-primary">
          Voltar para usuários
        </Link>
      </main>
    )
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
              ? 'Atualize os dados, perfil e acesso ao aplicativo do parceiro.'
              : 'Cadastre um usuário para acesso ao parceiro e ao aplicativo.'}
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
              <label className="mb-2 block text-sm font-bold text-text-base">Parceiro</label>

              {isEditing || !canManageMasterData ? (
                <input
                  type="text"
                  readOnly
                  disabled
                  value={
                    isEditing
                      ? (userEstablishmentName ?? 'Estabelecimento não informado')
                      : (currentUser?.establishment?.name ??
                        (currentUser?.establishment?.id || currentUser?.establishmentId
                          ? `Estabelecimento do operador (${(currentUser.establishment?.id || currentUser.establishmentId!).slice(0, 8)})`
                          : 'Estabelecimento não informado'))
                  }
                  className={READ_ONLY_INPUT_CLASS}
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
              <label htmlFor="user-email" className="mb-2 block text-sm font-bold text-text-base">
                {isEditing ? 'E-mail de contato' : 'E-mail'}
              </label>

              <input
                id="user-email"
                type="email"
                value={form.email}
                disabled={!canEditEmail}
                onChange={(e) =>
                  setForm({
                    ...form,
                    email: e.target.value,
                  })
                }
                className={!canEditEmail ? READ_ONLY_INPUT_CLASS : inputClassName('email')}
                placeholder={canEditEmail ? 'Digite o e-mail' : 'Não informado'}
              />
            </div>

            {isEditing && (
              <div>
                <label htmlFor="user-login" className="mb-2 block text-sm font-bold text-text-base">
                  Login
                </label>
                <input
                  id="user-login"
                  value={userQuery.data?.login ?? ''}
                  disabled
                  className={READ_ONLY_INPUT_CLASS}
                />
              </div>
            )}

            {canEditPhone && (
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">Telefone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary"
                  placeholder="+55 11 99999-9999"
                />
              </div>
            )}

            {canEditAppAccess && (
              <div className="flex items-center justify-between rounded-xl border border-border bg-input/40 p-4">
                <div>
                  <p className="text-sm font-bold text-text-base">Acesso ao aplicativo</p>
                  <p className="text-xs text-text-muted">
                    Permite que o usuário parceiro entre no app.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.appAccessEnabled}
                  aria-label="Alternar acesso ao aplicativo"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, appAccessEnabled: !prev.appAccessEnabled }))
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full ${form.appAccessEnabled ? 'bg-primary' : 'bg-border'}`}
                >
                  <span
                    className={`h-5 w-5 rounded-full bg-white transition-transform ${form.appAccessEnabled ? 'translate-x-6' : 'translate-x-1'}`}
                  />
                </button>
              </div>
            )}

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
                    submitAttempted && (!form.password || form.password.length < 8)
                      ? 'border-red-300 focus:border-red-400'
                      : 'border-border'
                  }`}
                  placeholder="Mínimo 8 caracteres"
                />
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
                  disabled={isEditingSelf || isBusy}
                  onClick={() => setForm((prev) => ({ ...prev, roleId: role.id }))}
                />
              ))}
            </div>
          )}

          {isEditingSelf && (
            <p className="mt-3 text-sm text-text-muted">
              O próprio perfil e suas concessões não podem ser alterados nesta tela.
            </p>
          )}

          {selectedRole && (
            <div className="mt-6 rounded-2xl border border-border bg-input/40 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-black text-text-base">Permissões do perfil</h3>
                <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-primary">
                  Perfil fixo do parceiro — não editável
                </span>
              </div>
              <ul className="mt-3 grid gap-2 text-sm text-text-muted md:grid-cols-2">
                {(selectedRole.permissions ?? []).map((permission) => (
                  <li
                    key={permission}
                    className="rounded-lg border border-border bg-card px-3 py-2"
                  >
                    {permission}
                  </li>
                ))}
              </ul>
              {!selectedRole.permissions && (
                <p className="mt-3 text-sm text-text-muted">
                  A API não informou as permissões deste perfil.
                </p>
              )}
            </div>
          )}

          {isEditing && savedRoleId && !isEditingSelf && (
            <div className="mt-6 rounded-2xl border border-border bg-input/40 p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-sm font-black text-text-base">Concessões do perfil salvo</h3>
                  <p className="mt-1 text-sm text-text-muted">
                    Alterar o perfil não remove permissões antigas automaticamente.
                  </p>
                  {savedRoleHasNoPermissions && (
                    <p className="mt-2 text-xs font-bold text-text-muted">
                      Este perfil não possui concessões a aplicar.
                    </p>
                  )}
                  {hasUnsavedRoleChange && (
                    <p className="mt-2 text-xs font-bold text-amber-600">
                      Salve o novo perfil antes de aplicar as concessões dele.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => grantProfileMutation.mutate()}
                  disabled={savedRoleHasNoPermissions || hasUnsavedRoleChange || isBusy}
                  className="rounded-xl border border-primary px-4 py-3 text-sm font-black text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:border-border disabled:text-text-muted"
                >
                  {grantProfileMutation.isPending
                    ? 'Aplicando...'
                    : 'Aplicar concessões do perfil salvo'}
                </button>
              </div>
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

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isBusy}
            className="flex cursor-pointer items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-8 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base disabled:cursor-not-allowed disabled:opacity-60"
          >
            {updateMutation.isPending || createMutation.isPending ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  )
}
