import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Layers,
  Monitor,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { usePermission } from '../features/auth/hooks/use-permission'
import { usePermissionsCatalog } from '../features/auth/hooks/use-permissions-catalog'
import type { PermissionFlag } from '../features/auth/permissions/permissions.catalog'
import { listProfiles } from '../features/profiles/api/profiles-api'
import {
  PERMISSION_CHANNEL_LABEL,
  PERMISSION_PRESENTATION,
} from '../features/profiles/permission-presentation'
import { createUser, getUser, updateUser } from '../features/users/api/users-api'
import {
  grantUserPermissions,
  grantUserProfile,
  listBusinessUnits,
  listCompanies,
  listUserCities,
  listUserGrants,
  listUserMemberships,
  removeUserMembership,
  revokeUserPermission,
  setUserCities,
  setUserMembership,
  type Company,
  type PermissionGrant,
} from '../features/users/api/user-access-api'
import { queryKeys } from '../lib/query/query-keys'
import { notify } from '../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'

interface MembershipDraft {
  company: Company
  unitIds: string[]
}

const USER_WRITE_STATUS_MESSAGES = {
  409: 'Este login (e-mail) já está em uso por outro usuário.',
  400: 'Revise os dados informados.',
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
} as const

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function getGrantStatus(grant: PermissionGrant): {
  status: 'active' | 'inactive' | 'expired'
  label: string
  dateText: string
} {
  const hasExpireDate = Boolean(grant.expiresAt && !isNaN(new Date(grant.expiresAt).getTime()))
  const isExpired = hasExpireDate && new Date(grant.expiresAt!) <= new Date()

  if (isExpired) {
    const formatted = new Date(grant.expiresAt!).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    return {
      status: 'expired',
      label: 'Expirada',
      dateText: `Expirou em ${formatted}`,
    }
  }

  if (grant.effective === false) {
    return {
      status: 'inactive',
      label: 'Inativa',
      dateText: 'Fora do escopo do canal',
    }
  }

  if (hasExpireDate) {
    const formatted = new Date(grant.expiresAt!).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    return {
      status: 'active',
      label: 'Ativa',
      dateText: `Válida até ${formatted}`,
    }
  }

  return {
    status: 'active',
    label: 'Ativa',
    dateText: 'Sem prazo de expiração',
  }
}

/** Formulário central separado do fluxo parceiro. Vínculos e cidades são
 * submetidos somente depois que a conta possui um id, como o contrato exige. */
export default function GavUserPage() {
  const { userId } = useParams()
  const editing = Boolean(userId)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasPermission, isPagana } = usePermission()
  const canManageStructure = hasPermission('canManageCompanyMembers')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [roleId, setRoleId] = useState('')
  const [active, setActive] = useState(true)
  const [memberships, setMemberships] = useState<MembershipDraft[]>([])
  const [cityIds, setCityIds] = useState<string[]>([])
  const [loadedMembershipCompanyIds, setLoadedMembershipCompanyIds] = useState<string[]>([])
  const [companyId, setCompanyId] = useState('')
  const [unitsForCompanyId, setUnitsForCompanyId] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [profileGrantId, setProfileGrantId] = useState('')
  const [profileGrantExpiresAt, setProfileGrantExpiresAt] = useState('')
  const [permissionGrantFlag, setPermissionGrantFlag] = useState<PermissionFlag | ''>('')
  const [permissionGrantExpiresAt, setPermissionGrantExpiresAt] = useState('')

  const profilesQuery = useQuery({ queryKey: ['profiles', 'gav'], queryFn: listProfiles })
  const profiles = useMemo(
    () => (profilesQuery.data ?? []).filter((profile) => profile.kind === 'gav'),
    [profilesQuery.data],
  )
  const permissionsCatalog = usePermissionsCatalog(true)
  const gavPermissions = useMemo(
    () => (permissionsCatalog.data ?? []).filter((permission) => permission.scope === 'gav'),
    [permissionsCatalog.data],
  )
  const companiesQuery = useQuery({
    queryKey: ['companies', 'for-gav-user'],
    queryFn: () => listCompanies(),
    enabled: hasPermission('canViewCompanyStructure'),
  })
  const unitsQuery = useQuery({
    queryKey: ['companies', unitsForCompanyId, 'units'],
    queryFn: () => listBusinessUnits(unitsForCompanyId),
    enabled: Boolean(unitsForCompanyId),
  })
  const userQuery = useQuery({
    queryKey: queryKeys.users.detail(userId ?? ''),
    queryFn: () => getUser(userId!),
    enabled: editing,
  })
  const membershipsQuery = useQuery({
    queryKey: ['users', userId, 'memberships'],
    queryFn: () => listUserMemberships(userId!),
    enabled: editing && canManageStructure,
  })
  const citiesQuery = useQuery({
    queryKey: ['users', userId, 'cities'],
    queryFn: () => listUserCities(userId!),
    enabled: editing && canManageStructure,
  })
  const cityLabelById = useMemo(() => {
    return Object.fromEntries(
      (citiesQuery.data ?? []).map((city) => [city.id, `${city.name} - ${city.uf}`]),
    )
  }, [citiesQuery.data])
  const availableCities = useMemo(() => {
    const byId = new Map<string, { id: string; label: string }>()
    for (const unit of unitsQuery.data?.items ?? []) {
      if (!unit.city) continue
      byId.set(unit.city.id, {
        id: unit.city.id,
        label: `${unit.city.name} - ${unit.city.uf}`,
      })
    }
    return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  }, [unitsQuery.data])
  const grantsQuery = useQuery({
    queryKey: ['users', userId, 'grants'],
    queryFn: () => listUserGrants(userId!),
    enabled: editing,
  })
  const canEditEmail = !editing || userQuery.data?.email == null

  // Hydrate editable drafts from remote user/access data.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!editing && profiles.length && !roleId) setRoleId(profiles[0].id)
  }, [editing, roleId, profiles])

  useEffect(() => {
    const user = userQuery.data
    if (!user) return
    setName(user.name ?? user.login)
    setEmail(user.email ?? '')
    setPhone(user.phone ?? '')
    // GET /users/:id returns the complete `role` object, not a separate
    // roleId. Reading the object is what restores the selected central role
    // when the editor is opened from the user list.
    setRoleId(typeof user.role === 'string' ? user.role : user.role.id)
    setActive(user.active)
  }, [userQuery.data])

  useEffect(() => {
    if (!membershipsQuery.data) return
    setLoadedMembershipCompanyIds(membershipsQuery.data.map((membership) => membership.companyId))
    setMemberships(
      membershipsQuery.data.map((membership) => ({
        company: { id: membership.companyId, name: membership.companyName, acronym: null },
        unitIds: membership.unitIds,
      })),
    )
  }, [membershipsQuery.data])

  useEffect(() => {
    if (citiesQuery.data) setCityIds(citiesQuery.data.map((city) => city.id))
  }, [citiesQuery.data])
  /* eslint-enable react-hooks/set-state-in-effect */

  const saveStructure = async (id: string) => {
    const currentCompanyIds = new Set(memberships.map((membership) => membership.company.id))
    const removedCompanyIds = loadedMembershipCompanyIds.filter(
      (companyId) => !currentCompanyIds.has(companyId),
    )
    await Promise.all([
      ...memberships.map((membership) =>
        setUserMembership(id, membership.company.id, membership.unitIds),
      ),
      ...removedCompanyIds.map((companyId) => removeUserMembership(id, companyId)),
    ])
    await setUserCities(id, cityIds)
  }

  const writeMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        const updated = await updateUser(userId!, {
          name: name.trim(),
          ...(canEditEmail && { email: email.trim() || null }),
          phone: phone.trim() || null,
          roleId,
          active,
        })
        if (canManageStructure) await saveStructure(userId!)
        return updated
      }
      const created = await createUser({
        login: email.trim(),
        email: email.trim(),
        name: name.trim(),
        phone: phone.trim() || null,
        password,
        roleId,
        establishmentId: null,
      })
      await saveStructure(created.id)
      return created
    },
    onSuccess: async (user) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.list() })
      queryClient.setQueryData(queryKeys.users.detail(user.id), user)
      if (!editing && memberships.length === 0) {
        notify.warning(
          'Usuário criado sem vínculo',
          'Sem vínculo esta conta não enxerga nenhuma operação.',
        )
      } else {
        notify.success(
          editing ? 'Usuário atualizado' : 'Usuário criado',
          'As alterações foram salvas com sucesso.',
        )
      }
      navigate(`/users/${user.id}`)
    },
    onError: (error) => {
      notify.error(
        'Não foi possível salvar',
        describeApiError(error, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise os dados e tente novamente.',
        }),
      )
    },
  })

  const invalidateGrants = async () => {
    await queryClient.invalidateQueries({ queryKey: ['users', userId, 'grants'] })
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId ?? '') })
  }

  function toIsoExpiresAt(val: string): string | undefined {
    if (!val.trim()) return undefined
    const date = new Date(val)
    return isNaN(date.getTime()) ? undefined : date.toISOString()
  }

  const grantProfileMutation = useMutation({
    mutationFn: () =>
      grantUserProfile(userId!, profileGrantId, toIsoExpiresAt(profileGrantExpiresAt)),
    onSuccess: async () => {
      setProfileGrantExpiresAt('')
      await invalidateGrants()
      notify.success('Perfil aplicado', 'As permissões do perfil foram concedidas ao usuário.')
    },
    onError: (error) => {
      notify.error(
        'Não foi possível aplicar o perfil',
        describeApiError(error, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise o perfil e tente novamente.',
        }),
      )
    },
  })

  const grantPermissionMutation = useMutation({
    mutationFn: () =>
      grantUserPermissions(userId!, {
        permissions: permissionGrantFlag ? [permissionGrantFlag] : undefined,
        expiresAt: toIsoExpiresAt(permissionGrantExpiresAt),
      }),
    onSuccess: async () => {
      setPermissionGrantFlag('')
      setPermissionGrantExpiresAt('')
      await invalidateGrants()
      notify.success('Permissão adicionada', 'A concessão foi registrada para o usuário.')
    },
    onError: (error) => {
      notify.error(
        'Não foi possível adicionar a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_PREREQUISITE_MISSING:
              'Esta permissão depende de outra concessão que ainda não está ativa.',
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise a permissão e tente novamente.',
        }),
      )
    },
  })

  const revokePermissionMutation = useMutation({
    mutationFn: (permission: PermissionFlag) => revokeUserPermission(userId!, permission),
    onSuccess: async () => {
      await invalidateGrants()
      notify.success('Permissão removida', 'A concessão foi removida do usuário.')
    },
    onError: (error) => {
      notify.error(
        'Não foi possível remover a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_REQUIRED_BY_GRANTED:
              'Esta permissão é pré-requisito de outra concessão ativa.',
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise a concessão e tente novamente.',
        }),
      )
    },
  })

  function addCompany() {
    const company = companiesQuery.data?.items.find((item) => item.id === companyId)
    if (!company || memberships.some((membership) => membership.company.id === company.id)) return
    setMemberships((current) => [...current, { company, unitIds: [] }])
    setUnitsForCompanyId(company.id)
    setCompanyId('')
  }

  function toggleUnit(company: Company, unitId: string) {
    setMemberships((current) =>
      current.map((membership) =>
        membership.company.id !== company.id
          ? membership
          : {
              ...membership,
              unitIds: membership.unitIds.includes(unitId)
                ? membership.unitIds.filter((id) => id !== unitId)
                : [...membership.unitIds, unitId],
            },
      ),
    )
  }

  function addExplicitCity(cityId: string) {
    if (!cityId) return
    setCityIds((current) => (current.includes(cityId) ? current : [...current, cityId]))
  }

  const invalid =
    !name.trim() ||
    (canEditEmail && !isEmail(email)) ||
    !roleId ||
    (!editing && password.length < 8)

  return (
    <div className="mx-auto max-w-6xl w-full min-w-0 space-y-6 pb-10">
      <Link
        to="/users"
        className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Voltar para usuários
      </Link>
      <div>
        <h1 className="text-3xl font-black tracking-tighter text-text-base">
          {editing ? 'Editar usuário GAV' : 'Novo usuário GAV'}
        </h1>
        <p className="mt-1 text-sm font-medium text-text-muted">
          Dados centrais, permissões, vínculos e cidades.
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setAttempted(true)
          if (!invalid) writeMutation.mutate()
        }}
        className="space-y-6 w-full min-w-0"
      >
        <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
          <h2 className="mb-5 text-lg font-black uppercase tracking-tighter">Dados</h2>
          <div className="grid gap-5 md:grid-cols-2">
            <label className="text-sm font-bold">
              Nome
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-2 h-12 w-full rounded-xl border border-border bg-input px-4 font-normal"
              />
            </label>
            <label className="text-sm font-bold">
              {editing ? 'E-mail de contato' : 'E-mail'}
              <input
                type="email"
                value={email}
                disabled={!canEditEmail}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={canEditEmail ? undefined : 'Não informado'}
                className={`mt-2 h-12 w-full rounded-xl border px-4 font-normal ${
                  canEditEmail
                    ? 'border-border bg-input'
                    : 'border-border/50 bg-input/40 text-text-muted cursor-not-allowed'
                }`}
              />
            </label>
            {editing && (
              <p className="text-sm text-text-muted md:col-span-2">
                Login (imutável): <strong className="break-all">{userQuery.data?.login ?? '...'}</strong>
              </p>
            )}
            <label className="text-sm font-bold">
              Telefone
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+55 11 99999-9999"
                className="mt-2 h-12 w-full rounded-xl border border-border bg-input px-4 font-normal"
              />
            </label>
            {!editing && (
              <label className="text-sm font-bold">
                Senha inicial
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="mt-2 h-12 w-full rounded-xl border border-border bg-input px-4 font-normal"
                />
              </label>
            )}
          </div>
          {attempted && invalid && (
            <p className="mt-3 text-sm font-bold text-red-500">
              Preencha os campos obrigatórios e use uma senha de ao menos 8 caracteres.
            </p>
          )}
        </section>
        <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
          <div className="mb-5">
            <h2 className="text-lg font-black uppercase tracking-tighter">Perfil de origem</h2>
            <p className="mt-1 text-sm font-medium text-text-muted">
              Define o perfil registrado na conta. As concessões efetivas ficam logo abaixo.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {profiles.map((role) => (
              <RoleCard
                key={role.id}
                title={role.label ?? role.name}
                label={role.name}
                description={role.description}
                selected={role.id === roleId}
                onClick={() => setRoleId(role.id)}
              />
            ))}
          </div>
        </section>
        {editing && (
          <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
                  Permissões concedidas
                </h2>
                <p className="mt-1 text-sm font-medium text-text-muted">
                  O perfil de origem é só o modelo base. As concessões ativas e a vigência real ficam registradas abaixo.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-black text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <ShieldCheck size={14} />
                  {grantsQuery.data?.filter((grant) => getGrantStatus(grant).status === 'active').length ?? 0} ativas
                </span>
                {(grantsQuery.data?.filter((grant) => getGrantStatus(grant).status !== 'active').length ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-border/40 px-3 py-1.5 text-xs font-black text-text-muted border border-border/50">
                    <Clock size={14} />
                    {grantsQuery.data?.filter((grant) => getGrantStatus(grant).status !== 'active').length} inativas/expiradas
                  </span>
                )}
              </div>
            </div>
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-border bg-input/25 p-5">
                <div>
                  <h3 className="text-sm font-black text-text-base">Conceder por perfil</h3>
                  <p className="mt-1 text-xs font-medium text-text-muted">
                    Cria ou atualiza uma concessão para cada permissão do perfil selecionado.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-bold text-text-muted">
                      Perfil
                      <select
                        value={profileGrantId}
                        onChange={(event) => setProfileGrantId(event.target.value)}
                        className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                        aria-label="Perfil para aplicar"
                      >
                        <option value="">Selecione um perfil</option>
                        {profiles.map((profile) => (
                          <option key={profile.id} value={profile.id}>
                            {profile.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-bold text-text-muted">
                      Expiração (opcional)
                      <input
                        type="datetime-local"
                        value={profileGrantExpiresAt}
                        onChange={(event) => setProfileGrantExpiresAt(event.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.preventDefault()
                        }}
                        className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                        aria-label="Expiração do perfil"
                      />
                    </label>
                  </div>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={!profileGrantId || grantProfileMutation.isPending}
                    onClick={() => grantProfileMutation.mutate()}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Plus size={16} /> Conceder perfil
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-border bg-input/25 p-5">
                <div>
                  <h3 className="text-sm font-black text-text-base">Conceder permissão avulsa</h3>
                  <p className="mt-1 text-xs font-medium text-text-muted">
                    Use quando o acesso não deve seguir exatamente um perfil-template.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-bold text-text-muted">
                      Permissão
                      <select
                        value={permissionGrantFlag}
                        onChange={(event) =>
                          setPermissionGrantFlag(event.target.value as PermissionFlag | '')
                        }
                        className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                        aria-label="Permissão para adicionar"
                      >
                        <option value="">Selecione uma permissão</option>
                        {gavPermissions.map((permission) => (
                          <option key={permission.name} value={permission.name}>
                            {PERMISSION_PRESENTATION[permission.name].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-bold text-text-muted">
                      Expiração (opcional)
                      <input
                        type="datetime-local"
                        value={permissionGrantExpiresAt}
                        onChange={(event) => setPermissionGrantExpiresAt(event.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.preventDefault()
                        }}
                        className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
                        aria-label="Expiração da permissão"
                      />
                    </label>
                  </div>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={!permissionGrantFlag || grantPermissionMutation.isPending}
                    onClick={() => grantPermissionMutation.mutate()}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Plus size={16} /> Conceder permissão
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-tight text-text-base">
                    Histórico de concessões
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-text-muted">
                    Vigências vigentes, inativas e históricas registradas para este usuário.
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {grantsQuery.data?.map((grant) => {
                  const { status, label: statusLabel, dateText } = getGrantStatus(grant)
                  const presentation = PERMISSION_PRESENTATION[grant.permission] ?? {
                    label: grant.permission,
                    description: 'Permissão do sistema',
                    channel: grant.channel ?? 'both',
                  }

                  return (
                    <div
                      key={grant.permission}
                      className={`group relative flex flex-col gap-4 rounded-2xl border p-4 sm:p-5 transition-all duration-200 min-w-0 md:flex-row md:items-center md:justify-between ${
                        status === 'active'
                          ? 'border-emerald-500/20 bg-emerald-500/[0.02] hover:border-emerald-500/40 hover:bg-emerald-500/[0.04]'
                          : status === 'expired'
                            ? 'border-amber-500/20 bg-amber-500/[0.02] hover:border-amber-500/40'
                            : 'border-border/60 bg-input/20 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div
                          className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : status === 'expired'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : 'bg-border/60 text-text-muted'
                          }`}
                        >
                          {status === 'active' ? (
                            <ShieldCheck size={18} />
                          ) : status === 'expired' ? (
                            <Clock size={18} />
                          ) : (
                            <ShieldAlert size={18} />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-text-base text-sm sm:text-base truncate">
                              {presentation.label}
                            </h4>
                            <span className="font-mono text-[11px] text-text-muted/80 bg-input/50 px-1.5 py-0.5 rounded border border-border/40 truncate max-w-[180px]">
                              {grant.permission}
                            </span>
                          </div>

                          {presentation.description && (
                            <p className="mt-1 text-xs text-text-muted line-clamp-1">
                              {presentation.description}
                            </p>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
                              {grant.channel === 'web' ? (
                                <Monitor size={12} className="text-blue-500" />
                              ) : grant.channel === 'app' ? (
                                <Smartphone size={12} className="text-purple-500" />
                              ) : (
                                <Layers size={12} className="text-indigo-500" />
                              )}
                              {PERMISSION_CHANNEL_LABEL[grant.channel] ?? grant.channel}
                            </span>

                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-page/80 px-2.5 py-1 text-xs font-semibold text-text-muted border border-border/50">
                              <Layers size={12} className="text-text-muted/70" />
                              {grant.grantedVia ? `Perfil: ${grant.grantedVia}` : 'Individual'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 pt-3 border-t border-border/40 md:pt-0 md:border-0 md:justify-end shrink-0">
                        <div className="flex flex-col items-start md:items-end gap-1">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${
                              status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                                : status === 'expired'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                                  : 'bg-border/60 text-text-muted border border-border'
                            }`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${
                                status === 'active'
                                  ? 'bg-emerald-500 animate-pulse'
                                  : status === 'expired'
                                    ? 'bg-amber-500'
                                    : 'bg-text-muted/50'
                              }`}
                            />
                            {statusLabel}
                          </span>

                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                            <Calendar size={12} className="text-text-muted/70" />
                            {dateText}
                          </span>
                        </div>

                        {isPagana && (
                          <button
                            type="button"
                            aria-label={`Remover ${presentation.label}`}
                            disabled={revokePermissionMutation.isPending}
                            onClick={() => revokePermissionMutation.mutate(grant.permission)}
                            className="flex size-9 items-center justify-center rounded-xl border border-border bg-card text-text-muted transition-all hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50 shrink-0"
                            title={`Remover ${presentation.label}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
                {grantsQuery.isSuccess && grantsQuery.data.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border px-4 py-6 text-sm font-medium text-text-muted text-center">
                    Nenhuma concessão registrada. Aplique um perfil ou adicione uma permissão avulsa.
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
        <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
          <h2 className="text-lg font-black uppercase tracking-tighter">Vínculos e cidades</h2>
          {!canManageStructure ? (
            <p className="mt-3 text-sm text-text-muted">
              Seu perfil não possui permissão para administrar vínculos. O cadastro continua
              disponível sem alterar o escopo.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-col sm:flex-row gap-3 min-w-0">
                <select
                  aria-label="Empresa do vínculo"
                  value={companyId}
                  onChange={(event) => setCompanyId(event.target.value)}
                  className="h-11 flex-1 min-w-0 rounded-xl border border-border bg-input px-3 text-sm"
                >
                  <option value="">Selecione uma empresa</option>
                  {companiesQuery.data?.items.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={addCompany}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 h-11 font-bold text-white"
                >
                  <Plus size={16} /> Adicionar
                </button>
              </div>
              <div className="mt-5 space-y-4">
                {memberships.map((membership) => (
                  <div key={membership.company.id} className="rounded-2xl border border-border p-4 min-w-0">
                    <div className="flex items-center justify-between gap-3 min-w-0">
                      <strong className="min-w-0 truncate">{membership.company.name}</strong>
                      <button
                        type="button"
                        aria-label={`Remover ${membership.company.name}`}
                        className="shrink-0 text-text-muted hover:text-red-600"
                        onClick={() =>
                          setMemberships((current) =>
                            current.filter((item) => item.company.id !== membership.company.id),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-text-muted">
                      Nenhuma sala marcada = todas as salas, inclusive futuras.
                    </p>
                    <button
                      type="button"
                      onClick={() => setUnitsForCompanyId(membership.company.id)}
                      className="mt-3 text-sm font-bold text-primary"
                    >
                      Escolher salas específicas
                    </button>
                    {unitsForCompanyId === membership.company.id && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {unitsQuery.data?.items.map((unit) => {
                          const selected = membership.unitIds.includes(unit.id)
                          return (
                            <label
                              key={unit.id}
                              className={`group flex min-w-0 items-start gap-3 rounded-xl border p-3 transition-all ${
                                selected
                                  ? 'border-primary bg-primary/5'
                                  : 'border-border bg-input/25 hover:border-primary/40'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleUnit(membership.company, unit.id)}
                                className="peer sr-only"
                              />
                              <span
                                aria-hidden="true"
                                className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 text-white transition-all peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20 ${
                                  selected
                                    ? 'border-primary bg-primary'
                                    : 'border-border bg-card group-hover:border-primary/60'
                                }`}
                              >
                                <Check
                                  size={13}
                                  strokeWidth={3}
                                  className={`transition-transform ${
                                    selected ? 'scale-100' : 'scale-0'
                                  }`}
                                />
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-bold text-text-base">
                                  {unit.name}
                                </span>
                                <span className="block truncate text-xs font-medium text-text-muted">
                                  {unit.city
                                    ? `${unit.city.name} - ${unit.city.uf}`
                                    : 'Cidade não resolvida'}
                                </span>
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-5 rounded-2xl border border-border bg-input/30 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="text-sm font-black text-text-base">Escopo de cidades</h3>
                    <p className="mt-1 text-xs font-medium text-text-muted">
                      {cityIds.length === 0
                        ? 'Usando as cidades derivadas das salas vinculadas.'
                        : 'Recorte explícito aplicado para este usuário.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCityIds([])}
                    className="rounded-xl border border-border px-3 py-2 text-xs font-black text-text-base transition-colors hover:border-primary hover:text-primary"
                  >
                    Usar cidades das salas
                  </button>
                </div>

                {cityIds.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {cityIds.map((cityId) => (
                      <span
                        key={cityId}
                        className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary"
                      >
                        {cityLabelById[cityId] ?? cityId}
                        <button
                          type="button"
                          aria-label={`Remover cidade ${cityLabelById[cityId] ?? cityId}`}
                          onClick={() =>
                            setCityIds((current) => current.filter((id) => id !== cityId))
                          }
                          className="rounded-full text-primary hover:text-red-600"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {availableCities.length > 0 && (
                  <label className="mt-4 block text-xs font-bold text-text-muted">
                    Adicionar cidade das salas exibidas
                    <select
                      value=""
                      onChange={(event) => addExplicitCity(event.target.value)}
                      className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal text-text-base"
                    >
                      <option value="">Selecione uma cidade</option>
                      {availableCities.map((city) => (
                        <option key={city.id} value={city.id} disabled={cityIds.includes(city.id)}>
                          {city.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="mt-4 block text-xs font-bold text-text-muted">
                  IDs de cidades explícitas (fallback técnico)
                  <input
                    value={cityIds.join(',')}
                    onChange={(event) =>
                      setCityIds(
                        event.target.value
                          .split(',')
                          .map((id) => id.trim())
                          .filter(Boolean),
                      )
                    }
                    placeholder="Vazio = cidades das salas vinculadas"
                    className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal text-text-base"
                  />
                </label>
              </div>
            </>
          )}
        </section>
        {editing && (
          <section className="flex items-center justify-between gap-4 rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
            <div className="min-w-0">
              <h2 className="text-lg font-black uppercase tracking-tighter">Situação</h2>
              <p className="text-sm text-text-muted">
                Desativar impede novos logins, sem apagar dados.
              </p>
            </div>
            <button
              type="button"
              aria-label="Alternar situação"
              onClick={() => setActive((value) => !value)}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${
                active ? 'bg-primary' : 'bg-border'
              }`}
            >
              <span
                className={`absolute top-1 left-1 flex h-6 w-6 items-center justify-center rounded-full bg-white transition-transform ${
                  active ? 'translate-x-6' : 'translate-x-0'
                }`}
              >
                {active ? (
                  <Check size={14} className="text-primary" />
                ) : (
                  <X size={14} className="text-text-muted" />
                )}
              </span>
            </button>
          </section>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={writeMutation.isPending}
            className="rounded-2xl bg-primary px-6 py-3 font-black text-white disabled:opacity-60"
          >
            {writeMutation.isPending ? 'Salvando...' : 'Salvar usuário GAV'}
          </button>
        </div>
      </form>
    </div>
  )
}
