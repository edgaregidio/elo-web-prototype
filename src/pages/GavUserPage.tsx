import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Plus, ShieldCheck, Trash2, X } from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { usePermission } from '../features/auth/hooks/use-permission'
import { useAuth } from '../features/auth/context/use-auth'
import { EmailVerifiedBadge } from '../features/auth/components/EmailVerifiedBadge'
import { sameUserId } from '../features/users/same-user-id'
import { handleOwnWriteError } from '../features/users/own-write-error'
import { usePermissionsCatalog } from '../features/auth/hooks/use-permissions-catalog'
import type { PermissionFlag } from '../features/auth/permissions/permissions.catalog'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { PERMISSION_PRESENTATION } from '../features/profiles/permission-presentation'
import { UserPasswordActions } from '../features/users/components/UserPasswordActions'
import { PendingEmailNotice } from '../features/users/components/PendingEmailNotice'
import { CancelPendingEmailChange } from '../features/users/components/CancelPendingEmailChange'
import {
  USER_EMAIL_CODE_MESSAGES,
  emailFieldErrorOf,
  emailHelpText,
  emailSaveNotice,
  type EmailBeforeWrite,
} from '../features/users/user-errors'
import { isValidEmail, sameEmail } from '../lib/email'
import { createUser, getUser, grantUserProfile, updateUser } from '../features/users/api/users-api'
import {
  grantUserPermissions,
  listBusinessUnits,
  listAllCompanies,
  listUserCities,
  listUserGrants,
  listUserMemberships,
  removeUserMembership,
  setUserCities,
  setUserMembership,
  type Company,
  type UserMembership,
} from '../features/users/api/user-access-api'
import type { UpdateUserInput, User } from '../features/users/types/user.types'
import { collidesWithServer, pendingEmailState, rebaseForm } from '../features/users/rebase-form'
import {
  handleUserVersionConflict,
  USER_VERSION_COLLISION_WARNING,
  USER_WRITE_CODE_MESSAGES,
} from '../features/users/user-version-conflict'
import { baseAfterWrite } from '../features/users/base-after-write'
import { accountOf, type UserAccountFields } from '../features/users/account-of'
import { resolveRoleId } from '../features/users/resolve-role-id'
import { Combobox } from '../components/common/Combobox'
import { queryKeys } from '../lib/query/query-keys'
import { notify } from '../components/@core/CustomToast'
import { GrantRequestForm } from '../features/users/components/GrantRequestForm'
import { UserGrantsHistory } from '../features/users/components/UserGrantsHistory'
import { userGrantsKey } from '../features/users/user-grants'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'

interface MembershipDraft {
  company: Company
  unitIds: string[]
  active: boolean
  allUnits: boolean
}

const USER_WRITE_STATUS_MESSAGES = {
  409: 'Já existe outro usuário com os dados informados.',
  400: 'Revise os dados informados.',
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
} as const

/** Formulário central separado do fluxo parceiro. Vínculos e cidades são
 * submetidos somente depois que a conta possui um id, como o contrato exige. */
/** Os campos da conta neste formulário; a mesma forma serve de base do PATCH. */
type AccountFields = Pick<UserAccountFields, 'name' | 'email' | 'phone' | 'roleId' | 'isActive'>

/** `accountOf` (o mapeamento compartilhado) recortado aos campos daqui. */
function gavAccountOf(user: User, roleId: string, base: AccountFields | null): AccountFields {
  const { name, email, phone, isActive } = accountOf(user, roleId, base)
  return { name, email, phone, roleId, isActive }
}

export default function GavUserPage() {
  const { userId } = useParams()
  return <GavUserForm key={userId ?? 'new'} userId={userId} />
}

function GavUserForm({ userId }: { userId?: string }) {
  const editing = Boolean(userId)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasPermission, isPagana, user: currentUser } = usePermission()
  const canManageStructure = hasPermission('canManageCompanyMembers')
  // Quem edita a PRÓPRIA conta não mexe no próprio acesso (perfil, situação,
  // concessões, vínculos, cidades): se desativar, rebaixar ou se conceder algo,
  // um administrador único tranca o tenant, e a trava de quatro olhos some.
  // Nome, e-mail e telefone seguem editáveis, como no formulário de parceiro.
  const isEditingSelf = editing && sameUserId(userId, currentUser?.id)
  const { writeOwnAccount, user: sessionUser } = useAuth()
  const [account, setAccount] = useState<AccountFields>({
    name: '',
    email: '',
    phone: '',
    roleId: '',
    isActive: true,
  })
  const { name, email, phone, roleId, isActive: active } = account
  const setField = useCallback(
    <K extends keyof AccountFields>(key: K, value: AccountFields[K]) =>
      setAccount((current) => ({ ...current, [key]: value })),
    [],
  )
  const [password, setPassword] = useState('')
  const [memberships, setMemberships] = useState<MembershipDraft[]>([])
  const [cityIds, setCityIds] = useState<string[]>([])
  /** A última versão da conta vinda do servidor: a base do PATCH e do rebase. */
  const loadedUser = useRef<AccountFields | null>(null)
  /**
   * Concorrência otimista (PP-240): a `version` que o próximo PATCH leva. Só
   * avança junto com a base quando a versão nova do servidor não colide com
   * o que foi editado aqui (`collidesWithServer`).
   */
  const loadedVersion = useRef<number | undefined>(undefined)
  /** O `pendingEmail` da mesma versão de `loadedUser` (PP-250). */
  const loadedPendingEmail = useRef<string | null | undefined>(undefined)
  /** O formulário como está agora, lido (não como dependência) pelo rebase. */
  const liveAccount = useRef(account)
  useEffect(() => {
    liveAccount.current = account
  })
  /** Empresas cujo vínculo já existe no servidor (carga + salvamentos). */
  const [savedCompanyIds, setSavedCompanyIds] = useState<ReadonlySet<string>>(new Set())
  const savedMemberships = useRef<UserMembership[] | null>(null)
  const savedCityIds = useRef<string[] | null>(null)
  const [structureHydrated, setStructureHydrated] = useState({ memberships: false, cities: false })
  const [selectedCityLabels, setSelectedCityLabels] = useState<Record<string, string>>({})
  /** O texto do campo de IDs enquanto ele tem o foco; `null` = segue `cityIds`. */
  const [cityIdsDraft, setCityIdsDraft] = useState<string | null>(null)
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
  // Todas as flags do catálogo, não só as de escopo `gav`: escopo `partner`
  // quer dizer "também concedível a parceiro", e são essas que os perfis GAV
  // Operacional e Financeiro carregam (`canIssueVouchers`, por exemplo).
  const gavPermissions = useMemo(() => permissionsCatalog.data ?? [], [permissionsCatalog.data])
  const companiesQuery = useQuery({
    queryKey: ['companies', 'for-gav-user'],
    queryFn: listAllCompanies,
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
  const cityLabelById = useMemo(() => {
    return Object.fromEntries([
      ...(citiesQuery.data ?? []).map((city) => [city.id, `${city.name} - ${city.uf}`]),
      ...availableCities.map((city) => [city.id, city.label]),
      ...Object.entries(selectedCityLabels),
    ])
  }, [citiesQuery.data, availableCities, selectedCityLabels])
  // Só o total de concessões ATIVAS, para o contador do cabeçalho: a lista em
  // si é paginada e filtrada no servidor (`UserGrantsHistory`, PP-385).
  const activeGrantsCountQuery = useQuery({
    queryKey: [...userGrantsKey(userId ?? ''), 'count', 'ACTIVE'],
    queryFn: () => listUserGrants(userId!, { status: 'ACTIVE', limit: 1 }),
    enabled: editing,
    select: (page) => page.total,
  })
  // PP-250: o e-mail é a credencial e volta a ser editável por quem
  // administra usuários (esta página já exige `canManageUsers`) — a troca não
  // vale na hora: fica pendente (`pendingEmail`) até o endereço novo
  // confirmar pelo link. Só numa API que omite o campo não há o que editar.
  const loadedEmail = userQuery.data?.email
  const canEditEmail = !editing || loadedEmail !== undefined
  // Obrigatório na criação; na edição, não pode ser apagado (a API recusa
  // `null`) — só a conta legada que nunca teve e-mail pode seguir sem. O
  // formato só vale para um endereço NOVO: na edição, o e-mail já salvo e
  // intocado não vai no PATCH (o mesmo critério do envio), e um legado fora
  // da regra local (`ana@gav.c`) não pode travar a edição dos outros campos.
  // O mesmo endereço em outra caixa também não é endereço novo: a API grava a
  // mudança só de caixa sem olhar o formato (só o que MUDA de endereço é
  // checado), então corrigir `Ana@Gav.c` para `ana@gav.c` não trava aqui.
  const emailUnchanged = editing && sameEmail(email, loadedEmail)
  const emailInvalid =
    canEditEmail &&
    (email.trim() === ''
      ? !editing || Boolean(loadedEmail?.trim())
      : !emailUnchanged && !isValidEmail(email.trim()))
  // A recusa da API sobre o endereço digitado (`EMAIL_TAKEN`), embaixo do
  // campo até ele ser editado.
  const [emailServerError, setEmailServerError] = useState<string | null>(null)

  /**
   * Aplica uma versão da conta vinda do servidor sobre `base`, a versão que o
   * formulário tomava como a do servidor. Sem base (primeira carga), preenche
   * tudo; com base, faz o rebase (`rebaseForm`, a mesma regra da
   * `UserCreatePage`): o campo igual à base passa ao valor do servidor, o
   * editado fica. A base do próximo PATCH passa a ser esta versão.
   *
   * `roleId` é o perfil já resolvido; quando a resposta não resolve contra os
   * perfis GAV (`''`), vale o perfil da base — nunca um perfil apagado só por
   * isso. Um campo que a API omite também fica o da base (`accountOf`).
   */
  const applyServerUser = useCallback(
    (user: User, resolvedRoleId: string, base: AccountFields | null) => {
      const next = gavAccountOf(user, resolvedRoleId || base?.roleId || '', base)
      // Campo editado aqui que o servidor também mudou: a versão não avança,
      // e o próximo PATCH é recusado (409) em vez de sobrescrever o outro
      // administrador em silêncio (PP-240).
      // PP-250: a troca de e-mail pendente entra na comparação (ver
      // `PendingEmailChange`).
      const pending = { previous: loadedPendingEmail.current, next: user.pendingEmail }
      // Calculado UMA vez: o mesmo estado vale para a colisão e para o rebase.
      const pendingState = base ? pendingEmailState(liveAccount.current, base, pending) : 'none'
      const collided =
        base !== null && collidesWithServer(liveAccount.current, base, next, pendingState)
      loadedUser.current = next
      loadedPendingEmail.current = user.pendingEmail
      if (!collided) loadedVersion.current = user.version
      setAccount((current) => (base ? rebaseForm(current, base, next, pendingState) : next))
      if (collided) {
        notify.warning(USER_VERSION_COLLISION_WARNING.title, USER_VERSION_COLLISION_WARNING.body)
      }
    },
    [],
  )

  /**
   * PP-250: a troca de e-mail pendente foi retirada AQUI ("Cancelar troca"):
   * a pendência de referência passa ao valor novo antes de a conta entrar no
   * cache (`CancelPendingEmailChange`), para o rebase não acusar colisão.
   */
  const beforeCancelledPendingEmail = useCallback((user: User) => {
    loadedPendingEmail.current = user.pendingEmail
  }, [])

  // Hydrate editable drafts from remote user/access data.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!editing && profiles.length && !roleId) setField('roleId', profiles[0].id)
  }, [editing, roleId, profiles, setField])

  useEffect(() => {
    const user = userQuery.data
    if (!user || (typeof user.role === 'string' && !user.roleId && profilesQuery.isPending)) {
      return
    }
    // Primeira carga ou versão nova do servidor (ex.: a releitura depois de
    // uma resposta perdida): `applyServerUser` preenche ou faz o rebase.
    applyServerUser(user, resolveRoleId(user, profiles), loadedUser.current)
  }, [userQuery.data, profiles, profilesQuery.isPending, applyServerUser])

  useEffect(() => {
    if (!membershipsQuery.data || savedMemberships.current !== null) return
    savedMemberships.current = membershipsQuery.data
    setSavedCompanyIds(new Set(membershipsQuery.data.map((membership) => membership.companyId)))
    setStructureHydrated((value) => ({ ...value, memberships: true }))
    setMemberships(
      membershipsQuery.data.map((membership) => ({
        company: { id: membership.companyId, name: membership.companyName, acronym: null },
        unitIds: membership.unitIds,
        active: membership.active,
        allUnits: membership.allUnits,
      })),
    )
  }, [membershipsQuery.data])

  useEffect(() => {
    if (!citiesQuery.data || savedCityIds.current !== null) return
    savedCityIds.current = citiesQuery.data.map((city) => city.id)
    setCityIds(savedCityIds.current)
    setStructureHydrated((value) => ({ ...value, cities: true }))
  }, [citiesQuery.data])
  /* eslint-enable react-hooks/set-state-in-effect */

  const membershipsReady = !editing || (membershipsQuery.isSuccess && structureHydrated.memberships)
  const citiesReady = !editing || (citiesQuery.isSuccess && structureHydrated.cities)
  const sameIds = (first: string[], second: string[]) =>
    first.length === second.length && first.every((id) => second.includes(id))

  const saveStructure = async (id: string) => {
    if (!canManageStructure || isEditingSelf) return
    if (membershipsReady) {
      const previous = savedMemberships.current ?? []
      for (const membership of memberships) {
        const saved = previous.find((item) => item.companyId === membership.company.id)
        if (
          saved &&
          saved.active === membership.active &&
          saved.allUnits === membership.allUnits &&
          sameIds(saved.unitIds, membership.unitIds)
        )
          continue
        // PUT reactivates the membership. An inactive link is changed only by
        // the explicit Reactivate action; the API has no active=false input.
        if (!membership.active) continue
        await setUserMembership(
          id,
          membership.company.id,
          membership.allUnits ? [] : membership.unitIds,
        )
        savedMemberships.current = [
          ...(savedMemberships.current ?? []).filter(
            (item) => item.companyId !== membership.company.id,
          ),
          {
            companyId: membership.company.id,
            companyName: membership.company.name,
            active: membership.active,
            allUnits: membership.allUnits,
            unitIds: membership.unitIds,
          },
        ]
      }
      for (const saved of previous) {
        if (memberships.some((item) => item.company.id === saved.companyId)) continue
        await removeUserMembership(id, saved.companyId)
        savedMemberships.current = (savedMemberships.current ?? []).filter(
          (item) => item.companyId !== saved.companyId,
        )
      }
    }
    // Só depois dos vínculos, e nunca se um deles falhou: uma lista de
    // cidades ESTREITA a conta, e as cidades oferecidas vêm das unidades da
    // empresa que está sendo vinculada.
    if (citiesReady && !sameIds(savedCityIds.current ?? [], cityIds)) {
      await setUserCities(id, cityIds)
      savedCityIds.current = [...cityIds]
    }
  }

  const writeMutation = useMutation({
    mutationFn: async () => {
      // Só o que MUDOU em relação ao que o formulário carregou: reenviar
      // `active`, `roleId` ou o e-mail intactos reverteria, em silêncio, o que
      // outro administrador mudou nesse meio tempo.
      const loaded = loadedUser.current
      const changes: UpdateUserInput = editing
        ? {
            ...(name.trim() !== loaded?.name && { name: name.trim() }),
            // Só um endereço de verdade: vazio nunca vai (a API não apaga a
            // credencial, e a conta legada sem e-mail segue sem).
            ...(canEditEmail &&
              email.trim() !== '' &&
              email.trim() !== loaded?.email.trim() && { email: email.trim() }),
            ...(userQuery.data?.phone !== undefined &&
              phone.trim() !== loaded?.phone && { phone: phone.trim() || null }),
            ...(!isEditingSelf && roleId !== loaded?.roleId && { roleId }),
            ...(!isEditingSelf && active !== loaded?.isActive && { active }),
          }
        : {}
      // A base do rebase da resposta sai do próprio `changes`
      // (`baseAfterWrite`): o que a tela mostrava nos campos do corpo, a base
      // de antes nos outros. Na criação, tudo foi enviado.
      const base: AccountFields =
        editing && loaded ? baseAfterWrite(loaded, account, changes) : account
      // `version` vai SÓ quando o PATCH de fato sai (PP-240): é a precondição
      // do envio, não um campo alterado, então não decide se o PATCH vazio é
      // pulado nem entra na base do rebase.
      const version = loadedVersion.current
      const body: UpdateUserInput = version === undefined ? changes : { ...changes, version }
      // A conta de ANTES do PATCH, para o aviso do e-mail (PP-250/PP-419).
      const emailBefore: EmailBeforeWrite = {
        email: loaded?.email,
        emailVerified: userQuery.data?.emailVerified,
        pendingEmail: loadedPendingEmail.current,
      }
      // Nada mudou nos dados da conta (a edição era só de vínculos ou cidades):
      // um PATCH vazio gastaria uma ida e, se falhasse, abortaria a estrutura.
      // A própria conta (PP-203): o PATCH roda sob a trava de credencial e o
      // provider pergunta ao servidor se a sessão sobreviveu. Nome, e-mail e
      // telefone não revogam hoje, mas quem decide é o servidor; encerrada,
      // a tela já é a do login — nada de cache nem navegação.
      if (editing && isEditingSelf && Object.keys(changes).length > 0) {
        const outcome = await writeOwnAccount((lock) => updateUser(userId!, body, lock), {
          deactivates: false,
        })
        if (outcome.sessionEnded) return { sessionEnded: true as const }
        return {
          user: outcome.result,
          wrote: true,
          base,
          structureError: false,
          requestedEmail: changes.email,
          emailBefore,
        }
      }
      const wrote = !editing || Object.keys(changes).length > 0
      const user = editing
        ? wrote
          ? await updateUser(userId!, body)
          : userQuery.data!
        : await createUser({
            // PP-250: sem `login` — a API o copia do e-mail.
            email: email.trim(),
            name: name.trim(),
            phone: phone.trim() || null,
            password,
            roleId,
            establishmentId: null,
          })
      const requestedEmail = editing ? changes.email : undefined
      try {
        await saveStructure(user.id)
        return { user, wrote, base, structureError: false, requestedEmail, emailBefore }
      } catch {
        return { user, wrote, base, structureError: true, requestedEmail, emailBefore }
      }
    },
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (outcome) => {
      // A sessão acabou com a escrita própria: a tela já é a do login.
      if ('sessionEnded' in outcome) return
      const { user, wrote, base, structureError, requestedEmail, emailBefore } = outcome
      setEmailServerError(null)
      // `lists()` é o prefixo de todas as listas; `list()` sem filtro não
      // casa com nenhuma lista filtrada em cache.
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
      if (wrote) {
        // Um GET do detalhe que saiu antes desta resposta (releitura, foco da
        // janela) pode trazer a conta de ANTES do PATCH: cancelado aqui, a
        // resposta dele é descartada e não reverte o que acabou de ser salvo.
        // Sem `await` entre o cancelamento e a escrita, nenhum GET novo entra.
        // Sem PATCH (só vínculos ou cidades), `user` é o snapshot da tela: o
        // GET em voo é mais novo e fica, e o cache não é sobrescrito.
        await queryClient.cancelQueries({ queryKey: queryKeys.users.detail(user.id), exact: true })
        queryClient.setQueryData(queryKeys.users.detail(user.id), user)
        // A resposta é a conta como está AGORA no servidor, com o que outro
        // administrador tenha mudado: rebase sobre `base` (o enviado nos
        // campos do corpo). O que a tela ainda mostra como enviado passa ao
        // valor do servidor; o que foi digitado durante o PATCH fica.
        applyServerUser(user, resolveRoleId(user, profiles), base)
      }
      // Vínculos e cidades em cache são de ANTES deste salvamento: sem isto,
      // reabrir o usuário preencheria a tela com eles.
      // Sem `await`: a navegação não espera uma consulta que pode nem
      // ter respondido ainda.
      void queryClient.invalidateQueries({ queryKey: ['users', user.id, 'memberships'] })
      void queryClient.invalidateQueries({ queryKey: ['users', user.id, 'cities'] })
      setSavedCompanyIds(new Set((savedMemberships.current ?? []).map((item) => item.companyId)))
      if (structureError) {
        notify.warning(
          editing
            ? 'Usuário atualizado; vínculos não concluídos'
            : 'Usuário criado; vínculos não concluídos',
          'Os dados do usuário foram salvos. Revise os vínculos e cidades antes de tentar novamente.',
        )
      } else if (!editing && memberships.length === 0) {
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
      // PP-250/PP-419: o aviso do e-mail enviado, se houver — troca pendente
      // (para onde o link foi), cadastro numa conta sem e-mail (vale na hora) ou
      // mudança só de caixa (link novo). Ver `emailSaveNotice`.
      const emailNotice = emailSaveNotice(user, requestedEmail, emailBefore)
      if (emailNotice) notify.info(emailNotice.title, emailNotice.description)
      navigate(`/usuarios/${user.id}`)
    },
    onError: (error) => {
      // Fim de sessão (silêncio) ou resposta perdida na própria conta
      // (aviso + releitura, que o rebase aplica): ver `handleOwnWriteError`.
      if (
        handleOwnWriteError(error, {
          isSelf: isEditingSelf,
          userId: userId ?? '',
          queryClient,
          title: 'Não foi possível salvar',
        })
      ) {
        return
      }
      setEmailServerError(emailFieldErrorOf(error))
      // PP-240: outro administrador salvou entre a leitura e este PATCH. Não
      // limpa o que foi digitado: relê a conta, e o rebase leva a `version`
      // nova para o próximo salvamento.
      handleUserVersionConflict(queryClient, userId ?? '', error)
      notify.error(
        'Não foi possível salvar',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            ...USER_EMAIL_CODE_MESSAGES,
            ...USER_WRITE_CODE_MESSAGES,
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Revise os dados e tente novamente.',
        }),
      )
    },
  })

  const invalidateGrants = async () => {
    await queryClient.invalidateQueries({ queryKey: userGrantsKey(userId ?? '') })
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
    meta: { skipGlobalErrorToast: true },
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
    meta: { skipGlobalErrorToast: true },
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

  function addCompany() {
    const company = companiesQuery.data?.find((item) => item.id === companyId)
    if (
      !membershipsReady ||
      !company ||
      memberships.some((membership) => membership.company.id === company.id)
    )
      return
    setMemberships((current) => [
      ...current,
      { company, unitIds: [], active: true, allUnits: true },
    ])
    setUnitsForCompanyId(company.id)
    setCompanyId('')
  }

  function toggleUnit(company: Company, unitId: string) {
    if (!membershipsReady) return
    setMemberships((current) =>
      current.map((membership) => {
        if (membership.company.id !== company.id || !membership.active) return membership
        const unitIds = membership.unitIds.includes(unitId)
          ? membership.unitIds.filter((id) => id !== unitId)
          : [...membership.unitIds, unitId]
        // Desmarcar a última sala NÃO vira "todas as salas": um PUT com a lista
        // vazia libera todas, as atuais e as futuras. Fica sem salas, e salvar é
        // bloqueado até o administrador escolher uma ou liberar todas de forma
        // explícita (`allowAllUnits`).
        return { ...membership, unitIds, allUnits: false }
      }),
    )
  }

  function allowAllUnits(company: Company) {
    if (!membershipsReady) return
    setMemberships((current) =>
      current.map((membership) =>
        membership.company.id === company.id && membership.active
          ? { ...membership, unitIds: [], allUnits: true }
          : membership,
      ),
    )
  }

  function commitCityIdsDraft() {
    if (cityIdsDraft === null) return
    setCityIds(
      cityIdsDraft
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    setCityIdsDraft(null)
  }

  function addExplicitCity(cityId: string) {
    if (!citiesReady || !cityId) return
    const city = availableCities.find((item) => item.id === cityId)
    if (city) setSelectedCityLabels((labels) => ({ ...labels, [cityId]: city.label }))
    setCityIds((current) => (current.includes(cityId) ? current : [...current, cityId]))
  }

  // Um vínculo ativo restrito sem nenhuma sala não se grava: iria como lista
  // vazia, que a API entende como "todas as salas".
  const membershipWithoutUnits = memberships.some(
    (membership) => membership.active && !membership.allUnits && membership.unitIds.length === 0,
  )
  const invalid =
    !name.trim() ||
    emailInvalid ||
    !roleId ||
    (!editing && password.length < 8) ||
    (!isEditingSelf && membershipWithoutUnits)

  return (
    <div className="mx-auto max-w-6xl w-full min-w-0 space-y-6 pb-10">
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
      {/* `noValidate`: quem valida é a página (`invalid`) — o e-mail legado já
          salvo (`ana@gav.com.`), que nem vai no PATCH, não pode ser barrado. */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          setAttempted(true)
          if (!invalid && !writeMutation.isPending && (!editing || userQuery.data))
            writeMutation.mutate()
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
                onChange={(event) => setField('name', event.target.value)}
                className="mt-2 h-12 w-full rounded-xl border border-border bg-input px-4 font-normal"
              />
            </label>
            <div>
              <label className="text-sm font-bold">
                E-mail
                <input
                  // `type="text"` de propósito (como o `EmailField` do login): o
                  // `type="email"` do Chrome grava o domínio com acento em
                  // punycode, e a pessoa não entraria digitando o endereço.
                  type="text"
                  inputMode="email"
                  value={email}
                  disabled={!canEditEmail}
                  aria-invalid={(attempted && emailInvalid) || Boolean(emailServerError)}
                  aria-describedby="gav-user-email-help"
                  onChange={(event) => {
                    setField('email', event.target.value)
                    setEmailServerError(null)
                  }}
                  placeholder={canEditEmail ? undefined : 'Não informado'}
                  className={`mt-2 h-12 w-full rounded-xl border px-4 font-normal ${
                    !canEditEmail
                      ? 'border-border/50 bg-input/40 text-text-muted cursor-not-allowed'
                      : (attempted && emailInvalid) || emailServerError
                        ? 'border-red-300 bg-input'
                        : 'border-border bg-input'
                  }`}
                />
              </label>
              <p id="gav-user-email-help" className="mt-1 text-xs text-text-muted">
                {emailHelpText({ editing, loadedEmail, active })}
              </p>
              {emailServerError && (
                <p role="alert" className="mt-1 text-sm font-semibold text-red-500">
                  {emailServerError}
                </p>
              )}
              {/* PP-248: o estado do e-mail SALVO (o da resposta), fora do
                  <label> para não mudar o nome acessível do campo. */}
              {editing && userQuery.data && (
                <div className="mt-2">
                  <EmailVerifiedBadge
                    email={userQuery.data.email}
                    // Com a validação desligada no ambiente (o `/auth/me` de
                    // quem administra diz), ninguém é validado: sem selo.
                    emailVerified={
                      sessionUser?.emailVerificationEnabled
                        ? userQuery.data.emailVerified
                        : undefined
                    }
                  />
                </div>
              )}
            </div>
            {editing && userQuery.data?.pendingEmail && (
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
                        version={() => loadedVersion.current}
                        inactive={userQuery.data.active === false}
                        onBeforeApply={beforeCancelledPendingEmail}
                      />
                    ) : undefined
                  }
                />
              </div>
            )}
            <label className="text-sm font-bold">
              Telefone
              <input
                value={phone}
                onChange={(event) => setField('phone', event.target.value)}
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
              {membershipWithoutUnits && !isEditingSelf
                ? 'Há um vínculo sem salas: escolha ao menos uma sala ou libere todas.'
                : emailInvalid
                  ? 'Informe um e-mail válido.'
                  : 'Preencha os campos obrigatórios e use uma senha de ao menos 8 caracteres.'}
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
                title={role.name}
                label={role.label}
                description={role.description}
                selected={role.id === roleId}
                disabled={isEditingSelf}
                onClick={() => setField('roleId', role.id)}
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
                  O perfil de origem é só o modelo base. As concessões ativas e a vigência real
                  ficam registradas abaixo.
                </p>
              </div>
              {activeGrantsCountQuery.isSuccess && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-black text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <ShieldCheck size={14} />
                    {activeGrantsCountQuery.data} ativas
                  </span>
                </div>
              )}
            </div>
            {isEditingSelf ? (
              <p className="mt-5 text-sm font-medium text-text-muted">
                As próprias concessões não podem ser alteradas nesta tela. Peça a outro
                administrador.
              </p>
            ) : (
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
            )}

            {!isEditingSelf && (
              <GrantRequestForm
                userId={userId!}
                flags={gavPermissions.map((permission) => permission.name)}
              />
            )}

            <UserGrantsHistory
              userId={userId!}
              userName={userQuery.data?.name || undefined}
              // Revogar é do superadmin Pagana (o servidor recusa os demais com
              // `SUPERADMIN_REQUIRED`), e nunca sobre a própria conta.
              canRevoke={isPagana && !isEditingSelf}
            />
          </section>
        )}
        <section className="rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-sm min-w-0">
          <h2 className="text-lg font-black uppercase tracking-tighter">Vínculos e cidades</h2>
          {!canManageStructure ? (
            <p className="mt-3 text-sm text-text-muted">
              Seu perfil não possui permissão para administrar vínculos. O cadastro continua
              disponível sem alterar o escopo.
            </p>
          ) : isEditingSelf ? (
            <p className="mt-3 text-sm text-text-muted">
              Os próprios vínculos e cidades não podem ser alterados nesta tela. Peça a outro
              administrador.
            </p>
          ) : (
            <>
              {editing && (!membershipsReady || !citiesReady) && (
                <p role="status" className="mt-3 text-sm text-text-muted">
                  Os vínculos e cidades ainda não estão disponíveis para edição. Salvar os dados
                  pessoais preserva o escopo atual.
                </p>
              )}
              {companiesQuery.isError && <p role="alert">Não foi possível carregar as empresas.</p>}
              <div className="mt-4 flex flex-col sm:flex-row gap-3 min-w-0">
                <div className="flex-1 min-w-0">
                  <label htmlFor="membership-company" className="sr-only">
                    Empresa do vínculo
                  </label>
                  <Combobox
                    id="membership-company"
                    value={companyId || null}
                    onChange={(value) => setCompanyId(value ?? '')}
                    options={(companiesQuery.data ?? []).map((company) => ({
                      value: company.id,
                      label: company.name,
                    }))}
                    searchable
                    disabled={
                      !membershipsReady || companiesQuery.isPending || companiesQuery.isError
                    }
                    placeholder="Buscar empresa"
                  />
                </div>
                <button
                  type="button"
                  disabled={!membershipsReady || !companyId}
                  onClick={addCompany}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 h-11 font-bold text-white"
                >
                  <Plus size={16} /> Adicionar
                </button>
              </div>
              <fieldset
                disabled={!membershipsReady || writeMutation.isPending}
                className="mt-5 space-y-4"
              >
                {memberships.map((membership) => (
                  <div
                    key={membership.company.id}
                    className="rounded-2xl border border-border p-4 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-3 min-w-0">
                      <strong className="min-w-0 truncate">{membership.company.name}</strong>
                      {/* Excluir um vínculo já salvo é só do superadmin Pagana
                          (a API responde 403 SUPERADMIN_REQUIRED); um vínculo
                          ainda não salvo qualquer um desfaz. */}
                      {(isPagana || !savedCompanyIds.has(membership.company.id)) && (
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
                      )}
                    </div>
                    <p className="mt-1 text-xs text-text-muted">
                      {membership.allUnits
                        ? 'Todas as salas, inclusive futuras.'
                        : membership.unitIds.length === 0
                          ? 'Nenhuma sala selecionada.'
                          : 'Somente as salas selecionadas.'}
                      {!membership.active && ' Vínculo inativo.'}
                    </p>
                    <button
                      type="button"
                      disabled={!membership.active}
                      onClick={() => setUnitsForCompanyId(membership.company.id)}
                      className="mt-3 text-sm font-bold text-primary"
                    >
                      Escolher salas específicas
                    </button>
                    {membership.active && !membership.allUnits && (
                      <button
                        type="button"
                        onClick={() => allowAllUnits(membership.company)}
                        className="mt-3 ml-4 text-sm font-bold text-primary"
                      >
                        Liberar todas as salas
                      </button>
                    )}
                    {!membership.active && (
                      <button
                        type="button"
                        onClick={() =>
                          setMemberships((current) =>
                            current.map((item) =>
                              item.company.id === membership.company.id
                                ? { ...item, active: true }
                                : item,
                            ),
                          )
                        }
                        className="mt-3 text-sm font-bold text-primary"
                      >
                        Reativar vínculo
                      </button>
                    )}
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
                                disabled={!membership.active}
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
              </fieldset>
              <fieldset
                disabled={!citiesReady || writeMutation.isPending}
                className="mt-5 rounded-2xl border border-border bg-input/30 p-4"
              >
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
                    value={cityIdsDraft ?? cityIds.join(',')}
                    onFocus={() => setCityIdsDraft(cityIds.join(','))}
                    // O texto vira lista só ao sair do campo: a cada tecla, a
                    // vírgula do ID seguinte sumia, e um ID pela metade já virava
                    // restrição de cidade.
                    onChange={(event) => setCityIdsDraft(event.target.value)}
                    onBlur={commitCityIdsDraft}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      commitCityIdsDraft()
                    }}
                    placeholder="Vazio = cidades das salas vinculadas"
                    className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal text-text-base"
                  />
                </label>
              </fieldset>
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
              disabled={isEditingSelf}
              onClick={() => setAccount((current) => ({ ...current, isActive: !current.isActive }))}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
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
        {editing && userQuery.data && (
          <UserPasswordActions
            key={userQuery.data.id}
            user={userQuery.data}
            temporaryPasswordReceivedAt={userQuery.dataUpdatedAt}
          />
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={writeMutation.isPending || (editing && !userQuery.data)}
            className="rounded-2xl bg-primary px-6 py-3 font-black text-white disabled:opacity-60"
          >
            {writeMutation.isPending ? 'Salvando...' : 'Salvar usuário GAV'}
          </button>
        </div>
      </form>
    </div>
  )
}
