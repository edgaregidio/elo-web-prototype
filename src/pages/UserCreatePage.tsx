import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Copy, Sparkles, X } from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { PasswordInput } from '../components/common/PasswordInput'
// import { PermissionSwitch } from '../components/common/users/PermissionSwitch'
// import { MOCK_USER_PERMISSIONS } from '../mocks/userPermissionsMock'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { listRoles } from '../features/roles/api/roles-api'
import {
  createUser,
  generateCandidatePassword,
  getUser,
  updateUser,
} from '../features/users/api/users-api'
import { UserPasswordActions } from '../features/users/components/UserPasswordActions'
import { copySecret } from '../features/users/copy-secret'
import { useMountedRef } from '../hooks/use-mounted-ref'
import {
  TEMPORARY_PASSWORD_MIN_LENGTH,
  TEMPORARY_PASSWORD_TOO_SHORT_MESSAGE,
  TEMPORARY_PASSWORD_TTL_LONG,
} from '../features/users/temporary-password'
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
  /** Opcional — marca a senha acima como temporária já na criação (PP-204). */
  temporaryPassword: boolean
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
    temporaryPassword: false,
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
  403: 'Seu usuário não tem permissão para gerenciar este usuário.',
  404: 'Este usuário não existe mais ou está fora do seu escopo.',
} as const

/** Mínimo de qualquer senha nova (`CreateUserDto`, `@MinLength(8)`). */
const PASSWORD_MIN_LENGTH = 8

/**
 * A regra da senha da criação, num lugar só (submit e borda vermelha):
 * tamanho em code points, como o voucher-api conta; a senha vai literal (sem
 * trim), então espaço ou quebra de linha nas pontas é recusado em vez de
 * aparado em silêncio. `null` = senha aceitável.
 */
function createPasswordError(password: string, temporary: boolean): string | null {
  const length = [...password].length
  if (length < PASSWORD_MIN_LENGTH) {
    return `Informe uma senha válida com no mínimo ${PASSWORD_MIN_LENGTH} caracteres.`
  }
  if (/^\s|\s$/.test(password)) return 'A senha não pode começar nem terminar com espaço.'
  if (temporary && length < TEMPORARY_PASSWORD_MIN_LENGTH) {
    return TEMPORARY_PASSWORD_TOO_SHORT_MESSAGE
  }
  return null
}

/** Prefixo de TODAS as listas de usuários (com qualquer filtro). */
const USERS_LIST_PREFIX = [...queryKeys.users.all, 'list'] as const

export default function UserCreatePage() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEditing = Boolean(userId)
  const [form, setForm] = useState<UserFormState>(() => createEmptyUserForm())
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  // A última senha gerada: o campo aparece revelado enquanto contiver
  // exatamente ela, para o operador conferir/copiar.
  const [generatedPassword, setGeneratedPassword] = useState<string | null>(null)
  const passwordVisible =
    showPassword || (generatedPassword !== null && form.password === generatedPassword)
  // Se o operador já mexeu no formulário desde a hidratação. Dados novos do
  // servidor só reidratam um formulário intocado: um refetch/atualização de
  // cache (ex.: ações de senha) não pode apagar o que o operador digitou.
  const dirty = useRef(false)
  // Os valores do servidor na última hidratação — o formulário e o
  // estabelecimento tirados do MESMO `User` —, com o usuário a que se
  // referem: o PATCH manda só o que o operador mudou em relação a eles (ver
  // `handleSubmit`).
  const baseline = useRef<{
    userId: string
    form: UserFormState
    establishmentId: string | null
  } | null>(null)
  const editForm: typeof setForm = (update) => {
    dirty.current = true
    setForm(update)
  }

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

  const updateMutation = useMutation({
    mutationFn: (input: Parameters<typeof updateUser>[1]) => updateUser(userId!, input),
    onSettled: () => {
      submitting.current = false
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.users.detail(userId!), updated)
      await queryClient.invalidateQueries({ queryKey: USERS_LIST_PREFIX })
      notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
      navigate('/users')
    },
    onError: (err) => {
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
    // `variables.password` é a senha em claro: a mutation cache não pode
    // guardá-la. `reset()` ao terminar solta a mutation e um `gcTime` curto a
    // descarta (não 0 — ver o comentário em UserPasswordActions).
    gcTime: 1000,
    // Sucesso ou erro: a senha não fica em `variables`.
    onSettled: () => {
      createMutation.reset()
      submitting.current = false
    },
    onSuccess: async (created, variables) => {
      await queryClient.invalidateQueries({ queryKey: USERS_LIST_PREFIX })
      notify.success('Usuário criado', 'O novo usuário foi cadastrado com sucesso.')
      // O usuário FOI criado: uma resposta sem o formato esperado não pode
      // virar "Erro ao criar" (que convidaria a criar de novo). Volta à lista.
      if (!created || typeof created.id !== 'string') {
        notify.warning(
          'Abra o usuário pela lista',
          'O usuário foi criado, mas a resposta do servidor veio incompleta.',
        )
        navigate('/users')
        return
      }
      // Quem diz se a senha ficou temporária é a RESPOSTA, não o pedido. O
      // POST devolve o mesmo `UserResponseDto` do GET (`toUserResponse` nos
      // dois, com papel e estabelecimento carregados — users.controller do
      // voucher-api): semeado no cache, ele vale como dado fresco (`staleTime`
      // do queryClient), então o formulário e o selo de validade do
      // `UserPasswordActions` aparecem na hora, sem GET extra.
      // Temporária = tem validade (`mustChangePassword` sozinho é a outra
      // marca, a de troca exigida sem senha temporária).
      const markedTemporary = Boolean(created.temporaryPasswordExpiresAt)
      if (variables.temporaryPassword && !markedTemporary) {
        notify.warning(
          'Senha não ficou temporária',
          'O usuário foi criado, mas o servidor não marcou a senha como temporária. Se precisar, gere uma senha temporária na página do usuário.',
        )
      }
      if (markedTemporary || variables.temporaryPassword) {
        queryClient.setQueryData(queryKeys.users.detail(created.id), created)
        navigate(`/users/${created.id}/edit`)
        return
      }
      navigate('/users')
    },
    onError: (err) => {
      notify.error(
        'Erro ao criar',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            // O mínimo do servidor pode ser maior que o checado aqui.
            TEMPORARY_PASSWORD_TOO_SHORT:
              'A senha temporária é curta demais para o servidor. Use "Gerar senha" para uma.',
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Não foi possível criar o usuário.',
        }),
      )
    },
  })

  // Gerador fora do React Query: a senha candidata nunca passa pela mutation
  // cache — vai direto do retorno da chamada para o formulário.
  const [generating, setGenerating] = useState(false)
  const mounted = useMountedRef()
  // Conta as "sessões" do formulário: muda a cada troca de modo/usuário na
  // mesma instância (criação → /users/:id/edit, ou outra criação). Uma
  // resposta da geração de uma sessão anterior é descartada.
  const formSession = useRef(0)
  const location = useLocation()
  const lastContext = useRef<string | null>(null)
  // O operador mexeu no checkbox "temporária" nesta criação: gerar de novo
  // não passa por cima da escolha dele.
  const temporaryTouched = useRef(false)
  // Travas síncronas (o `isPending`/`generating` só chegam no render
  // seguinte): um envio e uma geração por vez.
  const submitting = useRef(false)
  const generatingNow = useRef(false)
  // O operador digitou no campo de senha enquanto a geração estava em voo:
  // a senha gerada é descartada (com aviso), nunca sobrescreve a digitada.
  const typedDuringGeneration = useRef(false)

  async function handleGeneratePassword() {
    if (generatingNow.current) return
    generatingNow.current = true
    typedDuringGeneration.current = false
    const session = formSession.current
    setGenerating(true)
    try {
      const result = await generateCandidatePassword()
      if (!mounted.current || formSession.current !== session) return
      if (typeof result?.password !== 'string' || result.password.length === 0) {
        throw new Error('Resposta do gerador sem senha')
      }
      if (typedDuringGeneration.current) {
        notify.warning(
          'Senha gerada descartada',
          'Você digitou uma senha enquanto a outra era gerada; a gerada foi descartada.',
        )
        return
      }
      setForm((prev) => ({
        ...prev,
        password: result.password,
        temporaryPassword: temporaryTouched.current ? prev.temporaryPassword : true,
      }))
      // Revelada enquanto o campo tiver exatamente a senha gerada.
      setGeneratedPassword(result.password)
    } catch (err) {
      if (!mounted.current || formSession.current !== session) return
      notify.error(
        'Erro ao gerar senha',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          fallback: 'Não foi possível gerar uma senha.',
        }),
      )
    } finally {
      generatingNow.current = false
      if (mounted.current) setGenerating(false)
    }
  }

  useEffect(() => {
    if (roles.length > 0 && !form.roleId && !isEditing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing derived-state pattern, out of scope for the CI-gate task (2026-08-25); tracked as follow-up debt
      setForm((prev) => ({ ...prev, roleId: roles[0].id }))
    }
  }, [roles, form.roleId, isEditing])

  useEffect(() => {
    // O ÚNICO reset do formulário. Mudou o contexto (outra rota: criação ↔
    // edição, /create ↔ /createuser, outro usuário): a sessão do formulário
    // avança (respostas de geração antigas são descartadas) e o estado de
    // apresentação recomeça.
    if (lastContext.current !== location.key) {
      lastContext.current = location.key
      formSession.current += 1
      temporaryTouched.current = false
      setSubmitAttempted(false)
      setShowPassword(false)
      setGeneratedPassword(null)
    }
    if (!userId) {
      baseline.current = null
      dirty.current = false
      const defaultPartnerId = !canManageMasterData
        ? (currentUser?.establishment?.id ?? currentUser?.establishmentId ?? '')
        : ''
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset do formulário de criação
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
      dirty.current = false
      setForm(createEmptyUserForm())
      return
    }
    if (!userQuery.data) return
    // Primeira hidratação deste userId sempre; depois, só se intocado.
    const base = baseline.current
    if (base?.userId === userId && dirty.current) {
      // Formulário já editado: não reidrata. Exceção: "Ativo" que o operador
      // não tocou acompanha o servidor (outro admin desativou/reativou) — o
      // switch não pode mostrar um estado que a conta já não tem.
      const serverActive = userQuery.data.active
      const baseActive = base.form.isActive
      if (serverActive !== baseActive) {
        base.form = { ...base.form, isActive: serverActive }
        setForm((prev) =>
          prev.isActive === baseActive ? { ...prev, isActive: serverActive } : prev,
        )
      }
      return
    }
    dirty.current = false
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
      temporaryPassword: false,
      isPagana: Boolean(fetchedUser.pagana),
      isActive: fetchedUser.active,
    }
    baseline.current = {
      userId,
      form: hydrated,
      establishmentId: fetchedUser.establishment?.id ?? fetchedUser.establishmentId ?? null,
    }
    setForm(hydrated)
  }, [location.key, userId, userQuery.data, canManageMasterData, currentUser?.establishmentId])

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

    const passwordError = isEditing
      ? null
      : createPasswordError(form.password, form.temporaryPassword)
    if (passwordError) {
      notify.error('Senha inválida', passwordError)
      return
    }

    const targetEstablishmentId = canManageMasterData
      ? isGavCentral
        ? null
        : form.partnerId || null
      : currentUser?.establishmentId || null

    if (isEditing && userId) {
      const isChangingSelfWithoutPermission = isEditingSelf && !canManageMasterData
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
      const originalEstablishmentId = base.establishmentId
      const nameValue = form.name.trim() || null
      const emailValue = form.email.trim() || null
      const changes: Parameters<typeof updateUser>[1] = {
        ...(form.name.trim() !== original.name.trim() && { name: nameValue }),
        ...(form.email.trim() !== original.email.trim() && { email: emailValue }),
        ...(form.roleId !== original.roleId && { roleId: form.roleId }),
        ...(!isChangingSelfWithoutPermission &&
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
        notify.success('Nada a salvar', 'Nenhum dado do usuário foi alterado.')
        navigate('/users')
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
      // Senha é literal: vai exatamente o que foi digitado/copiado.
      password: form.password,
      roleId: form.roleId,
      name: form.name.trim() || null,
      email: form.email.trim() || null,
      establishmentId: targetEstablishmentId,
      // Só quando marcado: o campo é opcional no contrato (PP-204) e não deve
      // acoplar toda criação a um back que já o conheça.
      ...(form.temporaryPassword && { temporaryPassword: true }),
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
                  onChange={(value) => editForm({ ...form, partnerId: value ?? '' })}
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
                  editForm({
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
                  editForm({
                    ...form,
                    email: e.target.value,
                  })
                }
                className={inputClassName('email')}
                placeholder="Digite o e-mail"
              />
            </div>

            {!isEditing && (
              <div className="md:col-span-2">
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="user-password" className="block text-sm font-bold text-text-base">
                    Senha de Acesso
                  </label>
                  <div className="flex items-center gap-4">
                    {form.password && (
                      <button
                        type="button"
                        onClick={() =>
                          void copySecret(form.password, {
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
                      disabled={generating || createMutation.isPending}
                      className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary hover:text-primary-hover transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Sparkles size={14} />
                      {generating ? 'Gerando...' : 'Gerar senha'}
                    </button>
                  </div>
                </div>

                <div
                  className={`flex items-center h-12 rounded-xl border bg-input px-4 transition-all ${
                    submitAttempted && createPasswordError(form.password, form.temporaryPassword)
                      ? 'border-red-300 focus-within:border-red-400'
                      : 'border-border focus-within:border-primary'
                  }`}
                >
                  <PasswordInput
                    id="user-password"
                    autoComplete="new-password"
                    visible={passwordVisible}
                    onVisibleChange={(visible) => {
                      setShowPassword(visible)
                      setGeneratedPassword(null)
                    }}
                    required
                    value={form.password}
                    onChange={(e) => {
                      if (generatingNow.current) typedDuringGeneration.current = true
                      editForm({
                        ...form,
                        password: e.target.value,
                      })
                    }}
                    className="h-full w-full bg-transparent text-text-base outline-none placeholder:text-text-muted/50"
                    placeholder="Mínimo 8 caracteres"
                  />
                </div>

                <label className="mt-3 flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.temporaryPassword}
                    onChange={(e) => {
                      temporaryTouched.current = true
                      editForm((prev) => ({ ...prev, temporaryPassword: e.target.checked }))
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer"
                  />
                  <span className="text-xs text-text-muted">
                    <span className="font-bold text-text-base">Marcar como senha temporária</span> —
                    o usuário precisará trocá-la no primeiro acesso; vale por{' '}
                    {TEMPORARY_PASSWORD_TTL_LONG} e precisa de pelo menos{' '}
                    {TEMPORARY_PASSWORD_MIN_LENGTH} caracteres.
                  </span>
                </label>
                {(form.temporaryPassword ||
                  (generatedPassword !== null && form.password === generatedPassword)) && (
                  <p className="mt-2 text-xs font-bold text-amber-600">
                    Copie a senha e entregue ao usuário antes de salvar: depois de criado, ela não é
                    mostrada de novo.
                  </p>
                )}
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
                  onClick={() => editForm((prev) => ({ ...prev, isPagana: !prev.isPagana }))}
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
                  onClick={() => editForm((prev) => ({ ...prev, roleId: role.id }))}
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
                onClick={() => editForm((prev) => ({ ...prev, isActive: !prev.isActive }))}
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
              (isEditing && !userQuery.data) ||
              generating ||
              createMutation.isPending ||
              updateMutation.isPending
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
