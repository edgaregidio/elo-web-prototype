import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Plus, Trash2, X } from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { usePermission } from '../features/auth/hooks/use-permission'
import { listRoles } from '../features/roles/api/roles-api'
import { createUser, getUser, updateUser } from '../features/users/api/users-api'
import {
  listBusinessUnits,
  listCompanies,
  listUserCities,
  listUserGrants,
  listUserMemberships,
  setUserCities,
  setUserMembership,
  type Company,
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

/** Formulário central separado do fluxo parceiro. Vínculos e cidades são
 * submetidos somente depois que a conta possui um id, como o contrato exige. */
export default function GavUserPage() {
  const { userId } = useParams()
  const editing = Boolean(userId)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canManageStructure = hasPermission('canManageCompanyMembers')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [roleId, setRoleId] = useState('')
  const [active, setActive] = useState(true)
  const [memberships, setMemberships] = useState<MembershipDraft[]>([])
  const [cityIds, setCityIds] = useState<string[]>([])
  const [companyId, setCompanyId] = useState('')
  const [unitsForCompanyId, setUnitsForCompanyId] = useState('')
  const [attempted, setAttempted] = useState(false)

  const rolesQuery = useQuery({ queryKey: queryKeys.roles.list(), queryFn: listRoles })
  const roles = useMemo(
    () =>
      (rolesQuery.data ?? []).filter(
        (role) => role.name !== 'PARTNER_ADMIN' && role.name !== 'PARTNER_OPERATOR',
      ),
    [rolesQuery.data],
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
  const grantsQuery = useQuery({
    queryKey: ['users', userId, 'grants'],
    queryFn: () => listUserGrants(userId!),
    enabled: editing,
  })

  useEffect(() => {
    if (!editing && roles.length && !roleId) setRoleId(roles[0].id)
  }, [editing, roleId, roles])

  useEffect(() => {
    const user = userQuery.data
    if (!user) return
    setName(user.name ?? user.login)
    setEmail(user.email ?? '')
    setPhone(user.phone ?? '')
    setRoleId(user.roleId)
    setActive(user.active)
  }, [userQuery.data])

  useEffect(() => {
    if (!membershipsQuery.data) return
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

  const saveStructure = async (id: string) => {
    await Promise.all(
      memberships.map((membership) =>
        setUserMembership(id, membership.company.id, membership.unitIds),
      ),
    )
    if (cityIds.length) await setUserCities(id, cityIds)
  }

  const writeMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        const updated = await updateUser(userId!, {
          name: name.trim(),
          email: email.trim() || null,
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
      navigate(`/usuarios/${user.id}`)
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

  const invalid = !name.trim() || !isEmail(email) || !roleId || (!editing && password.length < 8)

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <Link
        to="/usuarios"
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
        className="space-y-6"
      >
        <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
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
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-12 w-full rounded-xl border border-border bg-input px-4 font-normal"
              />
            </label>
            {editing && (
              <p className="text-sm text-text-muted">
                Login (imutável): <strong>{userQuery.data?.login ?? '...'}</strong>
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
        {editing && (
          <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
            <h2 className="text-lg font-black uppercase tracking-tighter">Permissões</h2>
            <p className="mt-1 text-sm text-text-muted">
              Concessões efetivas, inclusive as expiradas.
            </p>
            <div className="mt-4 space-y-2">
              {grantsQuery.data?.map((grant) => {
                const expired = grant.expiresAt && new Date(grant.expiresAt) <= new Date()
                return (
                  <div
                    key={grant.permission}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3 text-sm"
                  >
                    <strong>{grant.permission}</strong>
                    <span>{grant.grantedVia ?? 'individual'}</span>
                    <span className={expired ? 'text-text-muted' : ''}>
                      {expired
                        ? 'Expirada'
                        : grant.expiresAt
                          ? new Date(grant.expiresAt).toLocaleDateString('pt-BR')
                          : 'Sem prazo'}
                    </span>
                  </div>
                )
              })}
              {grantsQuery.isSuccess && grantsQuery.data.length === 0 && (
                <p className="text-sm text-text-muted">Nenhuma concessão registrada.</p>
              )}
            </div>
          </section>
        )}
        <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
          <h2 className="mb-5 text-lg font-black uppercase tracking-tighter">Perfil de origem</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {roles.map((role) => (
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
        <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
          <h2 className="text-lg font-black uppercase tracking-tighter">Vínculos e cidades</h2>
          {!canManageStructure ? (
            <p className="mt-3 text-sm text-text-muted">
              Seu perfil não possui permissão para administrar vínculos. O cadastro continua
              disponível sem alterar o escopo.
            </p>
          ) : (
            <>
              <div className="mt-4 flex gap-3">
                <select
                  value={companyId}
                  onChange={(event) => setCompanyId(event.target.value)}
                  className="h-11 flex-1 rounded-xl border border-border bg-input px-3"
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
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 font-bold text-white"
                >
                  <Plus size={16} /> Adicionar
                </button>
              </div>
              <div className="mt-5 space-y-4">
                {memberships.map((membership) => (
                  <div key={membership.company.id} className="rounded-2xl border border-border p-4">
                    <div className="flex justify-between">
                      <strong>{membership.company.name}</strong>
                      <button
                        type="button"
                        aria-label={`Remover ${membership.company.name}`}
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
                    {unitsForCompanyId === membership.company.id &&
                      unitsQuery.data?.items.map((unit) => (
                        <label key={unit.id} className="mt-3 flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={membership.unitIds.includes(unit.id)}
                            onChange={() => toggleUnit(membership.company, unit.id)}
                          />
                          {unit.name}
                        </label>
                      ))}
                  </div>
                ))}
              </div>
              <label className="mt-5 block text-sm font-bold">
                Cidades (IDs separados por vírgula)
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
                  className="mt-2 h-11 w-full rounded-xl border border-border bg-input px-3 font-normal"
                />
              </label>
            </>
          )}
        </section>
        {editing && (
          <section className="flex items-center justify-between rounded-3xl border border-border bg-card p-8 shadow-sm">
            <div>
              <h2 className="text-lg font-black uppercase tracking-tighter">Situação</h2>
              <p className="text-sm text-text-muted">
                Desativar impede novos logins, sem apagar dados.
              </p>
            </div>
            <button
              type="button"
              aria-label="Alternar situação"
              onClick={() => setActive((value) => !value)}
              className={`relative h-8 w-14 rounded-full ${active ? 'bg-primary' : 'bg-border'}`}
            >
              <span
                className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-transform ${active ? 'translate-x-1' : '-translate-x-6'}`}
              >
                {active ? <Check size={14} className="m-1.5" /> : <X size={14} className="m-1.5" />}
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
