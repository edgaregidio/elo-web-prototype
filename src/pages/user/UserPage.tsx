import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, FormEvent, SetStateAction } from 'react'
import {
  Link,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '../../components/@core/PageHeader'
import type { PermissionProfile } from '../../features/profiles/types/profile.types'
import { resolveRoleId } from '../../features/users/resolve-role-id'
import { listProfiles } from '../../features/profiles/api/profiles-api'
import {
  createUser,
  generateCandidatePassword,
  getUser,
  updateUser,
} from '../../features/users/api/users-api'
import { LEAVE_CONFIRM_MESSAGE, useLeaveGuard } from '../../hooks/use-leave-guard'
import { useMountedRef } from '../../hooks/use-mounted-ref'
import {
  TEMPORARY_PASSWORD_MIN_LENGTH,
  temporaryPasswordTooShortMessage,
} from '../../features/users/temporary-password'
import {
  PROFILE_ASSIGNMENT_CODE_MESSAGES,
  USER_ACCESS_STATUS_MESSAGES,
  USER_EMAIL_CODE_MESSAGES,
  emailFieldErrorOf,
  emailSaveNotice,
  type EmailBeforeWrite,
} from '../../features/users/user-errors'
import { isValidEmail, sameEmail } from '../../lib/email'
import { queryKeys } from '../../lib/query/query-keys'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { useAuth } from '../../features/auth/context/use-auth'
import { sameUserId } from '../../features/users/same-user-id'
import { userGrantsKey } from '../../features/users/user-grants'
import { handleOwnWriteError } from '../../features/users/own-write-error'
import { collidesWithServer, pendingEmailState, rebaseForm } from '../../features/users/rebase-form'
import {
  handleUserVersionConflict,
  USER_VERSION_COLLISION_WARNING,
  USER_WRITE_CODE_MESSAGES,
} from '../../features/users/user-version-conflict'
import { baseAfterWrite } from '../../features/users/base-after-write'
import { accountOf, type UserAccountFields } from '../../features/users/account-of'
import type { UpdateUserInput, User } from '../../features/users/types/user.types'
import { notify } from '../../components/@core/CustomToast'
import { profileSwitchErrorMessages } from '../../features/users/grant-errors'
import { usePermissionPresentation } from '../../features/auth/hooks/use-permission-presentation'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import { UserDadosTab } from './tabs/UserDadosTab'
import { UserSenhaTab } from './tabs/UserSenhaTab'
import { UserPermissoesTab } from './tabs/UserPermissoesTab'
import { UserConcessoesTab } from './tabs/UserConcessoesTab'
import { UserHistoricoTab } from './tabs/UserHistoricoTab'
import { createPasswordError, operatorEstablishmentId, stripTabSuffix } from './user-page-utils'

export type RequiredField = 'partnerId' | 'name' | 'email'

/** A senha da criação e de onde ela veio: "Gerar" põe `generated`; QUALQUER edição do operador vira `typed`. */
export interface PasswordState {
  source: 'generated' | 'typed'
  value: string
}

/** Os campos do formulário são exatamente os da conta no servidor (`accountOf`). */
export type UserFormState = UserAccountFields

/**
 * O contexto que o `<Outlet>` da casca entrega a cada aba (`useOutletContext<UserOutletContext>()`).
 * Cresce incrementalmente: os campos usados só pelas abas das Tarefas 6-8 (perfil de acesso,
 * concessões, histórico etc.) entram aqui quando essas tarefas os extraem — não antes.
 */
export interface UserOutletContext {
  isEditing: boolean
  canManageMasterData: boolean
  isCurrentUserPagana: boolean
  isEditingSelf: boolean
  operatorScopeUnknown: boolean
  form: UserFormState
  setForm: Dispatch<SetStateAction<UserFormState>>
  submitAttempted: boolean
  hasFieldError: (field: RequiredField) => boolean
  inputClassName: (field: RequiredField) => string
  userQuery: UseQueryResult<User>
  userEstablishmentName: string | undefined
  emailEditable: boolean
  /** A recusa da API sobre o e-mail digitado (`EMAIL_TAKEN`...), embaixo do campo. */
  emailServerError: string | null
  setEmailServerError: Dispatch<SetStateAction<string | null>>
  /**
   * PP-240: a `version` que o próximo PATCH leva, lida NA HORA (o "Cancelar
   * troca" de e-mail manda a mesma que o "Salvar" mandaria).
   */
  currentVersion: () => number | undefined
  /** PP-250: ver `beforeCancelledPendingEmail` em `UserPage`. */
  beforeCancelledPendingEmail: (user: User) => void
  saving: boolean
  generating: boolean
  savedRoleId: string | undefined
  /** PP-504: o perfil atual da conta (id e nome), para o seletor achar um perfil arquivado. */
  currentProfile: { id: string; label: string } | undefined
  roles: PermissionProfile[]
  rolesQuery: UseQueryResult<PermissionProfile[]>
  handleSubmitDados: (event: FormEvent<HTMLFormElement>) => void
  handleSubmitPermissoes: (event: FormEvent<HTMLFormElement>) => void
  password: PasswordState
  setPassword: Dispatch<SetStateAction<PasswordState>>
  passwordVisible: boolean
  setPasswordVisible: Dispatch<SetStateAction<boolean>>
  temporaryPassword: boolean
  setTemporaryPassword: Dispatch<SetStateAction<boolean>>
  temporaryMinLength: number
  handleGeneratePassword: () => Promise<void>
  generated: boolean
}

function createEmptyUserForm(): UserFormState {
  return {
    partnerId: '',
    name: '',
    email: '',
    phone: '',
    appAccessEnabled: true,
    roleId: '',
    isPagana: false,
    isActive: true,
  }
}

/**
 * POST e PATCH de usuário recusam do mesmo jeito (users.controller): o 409 do
 * e-mail em uso vem com `code` (`EMAIL_TAKEN`, PP-250 — o e-mail é o login), e
 * este é o de um 409 sem código; 400 sem `code` é validação do corpo (DTO,
 * perfil ou estabelecimento desconhecido), 403 é permissão/escopo.
 */
const USER_WRITE_STATUS_MESSAGES = {
  409: 'Este e-mail já está em uso por outro usuário.',
  400: 'Revise os dados informados.',
  ...USER_ACCESS_STATUS_MESSAGES,
} as const

/**
 * Revisão final (PP-287): o `confirm` de trocar de aba com Dados/Permissões
 * não salvos (Tarefa 9) usava o MESMO texto do guard de senha
 * (`LEAVE_CONFIRM_MESSAGE`) — sem sentido aqui, não há senha nenhuma em
 * jogo. `useLeaveGuard` escolhe entre esta frase e `LEAVE_CONFIRM_MESSAGE`
 * por navegação, ver `shouldBlockTo`/`message` abaixo.
 */
const UNSAVED_TAB_CHANGES_MESSAGE =
  'Você tem alterações não salvas nesta aba. Se continuar, elas serão perdidas. Continuar?'

/**
 * Criação e edição de usuário: a casca de abas. Dono de todo o estado e das
 * mutations — cada aba (`UserDadosTab`, `UserSenhaTab` e as que as Tarefas 6-8
 * adicionam) recebe a fatia que usa via `useOutletContext<UserOutletContext>()`. A rota
 * monta UMA instância por contexto (`key` = id do usuário ou caminho da
 * criação, ver `routes.tsx`): trocar de usuário ou de modo remonta a página,
 * então nada de um formulário sobra no outro e nenhum reset manual é preciso.
 */
export function UserPage() {
  const { userId } = useParams()
  const { pathname } = useLocation()
  // A rota ancestral que monta esta casca é um splat (`/users/.../*`, ver
  // `routes.tsx`): o "pathname da rota" dela acompanha a URL ATUAL, então um
  // `to` relativo nas `NavLink` da navegação de abas (fora do `<Routes>`
  // interno) resolveria contra a aba ativa, não contra a base da página —
  // trocar de aba iria "andando" a cada clique. `stripTabSuffix` tira o
  // sufixo de aba e sobra a base estável, usada para montar `to` ABSOLUTO em
  // cada `NavLink`.
  const basePath = stripTabSuffix(pathname)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEditing = Boolean(userId)
  const { user: currentUser, hasPermission, isPagana: isCurrentUserPagana } = usePermission()
  const { namedLabelOf: permissionLabelOf } = usePermissionPresentation()
  const { writeOwnAccount } = useAuth()
  const canManageMasterData = hasPermission('canManageMasterData')
  // Quem não gerencia cadastros não escolhe parceiro: `form.partnerId` nem é
  // usado (o envio e a exibição usam o estabelecimento do operador).
  const [form, setForm] = useState<UserFormState>(createEmptyUserForm)
  const [submitAttempted, setSubmitAttempted] = useState(false)
  // A senha da criação e de onde ela veio: "Gerar" põe `generated`; QUALQUER
  // edição do operador vira `typed`.
  const [password, setPassword] = useState<PasswordState>({
    source: 'typed',
    value: '',
  })
  // Gerada e ainda não alterada: só para o aviso "copie antes de salvar".
  const generated = password.source === 'generated' && password.value !== ''
  // Visibilidade e "temporária" são decisões do operador; "Gerar" as liga de
  // forma explícita, e nenhuma edição as muda sozinha.
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [temporaryPassword, setTemporaryPassword] = useState(false)
  // Mínimo da temporária informado pelo gerador (o do servidor); `null` =
  // ainda desconhecido, e a checagem local usa o padrão.
  const [serverMinLength, setServerMinLength] = useState<number | null>(null)
  const temporaryMinLength = serverMinLength ?? TEMPORARY_PASSWORD_MIN_LENGTH
  // O formulário como o servidor o descreve na última hidratação: cada PATCH
  // (`handleSubmitDados`, `handleSubmitPermissoes`) manda só o que o operador
  // mudou em relação a ele, no assunto daquele handler. É uma `ref` (não
  // dispara render por si) porque só é lido dentro de handlers/efeitos.
  const baseline = useRef<UserFormState | null>(null)
  // Espelho em estado da MESMA atribuição (único ponto: o efeito de
  // hidratação abaixo) — só para o cálculo de "sujo" da Tarefa 9, que
  // precisa comparar contra a baseline DURANTE o render; ler `baseline.current`
  // ali violaria a regra dos hooks (refs não se leem em render, só em
  // handlers/efeitos). Nunca é escrito em nenhum outro lugar.
  const [baselineState, setBaselineState] = useState<UserFormState | null>(null)
  /**
   * Concorrência otimista (PP-240): a `version` que o próximo PATCH leva —
   * de QUALQUER handler (`handleSubmitDados`, `handleSubmitPermissoes`) e do
   * "Cancelar troca" de e-mail. Só avança junto com a baseline quando a
   * versão nova do servidor não colide com o que foi editado aqui
   * (`collidesWithServer`, em `applyServerUser`).
   */
  const baselineVersion = useRef<number | undefined>(undefined)
  /** O `pendingEmail` da mesma versão da baseline (PP-250). */
  const baselinePendingEmail = useRef<string | null | undefined>(undefined)

  // Sem diferença de caixa (`sameUserId`): `/usuarios/<ID-EM-MAIÚSCULAS>` é
  // a própria conta, e a escrita dela PRECISA passar por `writeOwnAccount`.
  const isEditingSelf = isEditing && sameUserId(userId, currentUser?.id)
  // Quem não gerencia cadastros cria/edita no PRÓPRIO escopo: sem o perfil
  // do operador ainda, não há escopo a enviar (nada de `null` por falta de
  // dados). Salvar fica travado até ele chegar.
  const operatorScopeUnknown = !canManageMasterData && !currentUser

  const rolesQuery = useQuery({
    queryKey: queryKeys.profiles.list(),
    queryFn: listProfiles,
  })

  const roles = (rolesQuery.data ?? []).filter((profile) => profile.kind === 'partner')

  const userQuery = useQuery({
    queryKey: queryKeys.users.detail(userId ?? ''),
    queryFn: () => getUser(userId!),
    enabled: isEditing,
  })

  // PP-250: o e-mail é a credencial e volta a ser editável por quem
  // administra usuários (a rota já exige `canManageUsers`) — a troca fica
  // pendente (`pendingEmail`) até o endereço novo confirmar pelo link. Só
  // numa API que omite o campo não há o que editar.
  const emailEditable =
    !isEditing || (userQuery.data !== undefined && userQuery.data.email !== undefined)
  // Na edição, apagar o e-mail não é permitido (a API recusa `null`): só a
  // conta legada que nunca teve e-mail pode seguir sem.
  const savedEmail = userQuery.data?.email?.trim() ?? ''
  // A recusa da API sobre o endereço digitado (`EMAIL_TAKEN`,
  // `LOGIN_EMAIL_MISMATCH`), embaixo do campo até ele ser editado.
  const [emailServerError, setEmailServerError] = useState<string | null>(null)
  const savedRoleId = resolveRoleId(userQuery.data, rolesQuery.data)
  // PP-504: perfil arquivado some da lista de perfis; o nome vem da própria
  // conta, como em GavUserPage, para o seletor mostrar o perfil atual.
  const savedRole = userQuery.data?.role
  const currentProfile =
    isEditing && savedRoleId && typeof savedRole === 'object' && savedRole !== null
      ? { id: savedRoleId, label: savedRole.label ?? savedRole.name }
      : undefined
  const selectedProfile = roles.find((role) => role.id === form.roleId)

  const isGavCentral = false

  const userEstablishmentName = userQuery.data?.establishment?.name

  // Criação, edição e gerador fora do React Query (`useMutation`): a senha
  // (em claro) nunca passa pela mutation cache — vai direto do formulário
  // para a chamada e da resposta para o formulário.
  const [generating, setGenerating] = useState(false)
  const mounted = useMountedRef()
  // Travas síncronas (o `isPending`/`generating` só chegam no render
  // seguinte, e servem só à UI): uma para o envio, outra para a geração.
  const submitting = useRef(false)
  const [saving, setSaving] = useState(false)
  const generatingNow = useRef(false)
  async function handleGeneratePassword() {
    // Nem durante outra geração nem durante o envio (o campo fica travado).
    if (generatingNow.current || submitting.current) return
    generatingNow.current = true
    setGenerating(true)
    try {
      const result = await generateCandidatePassword()
      // Saiu da página (ou trocou de contexto, que a remonta): descarta.
      if (!mounted.current) return
      const candidate: unknown = result?.password
      // Só a forma: texto não vazio, sem espaço nas pontas (vai literal). O
      // mínimo da temporária quem decide é o servidor.
      if (typeof candidate !== 'string' || candidate === '' || candidate.trim() !== candidate) {
        notify.error('Erro ao gerar senha', 'O gerador devolveu uma senha inválida.')
        return
      }
      setPassword({ source: 'generated', value: candidate })
      const minLength: unknown = result?.minLength
      if (typeof minLength === 'number' && Number.isInteger(minLength) && minLength > 0) {
        setServerMinLength(minLength)
      }
      // Gerada → marcada como temporária e revelada, de forma explícita.
      setTemporaryPassword(true)
      setPasswordVisible(true)
    } catch (err) {
      if (!mounted.current) return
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
    // O primeiro perfil atribuível (restrito é só da Pagana).
    const first = roles.find((role) => isCurrentUserPagana || !role.restricted)
    if (first && !form.roleId && !isEditing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing derived-state pattern, out of scope for the CI-gate task (2026-08-25); tracked as follow-up debt
      setForm((prev) => ({ ...prev, roleId: first.id }))
    }
  }, [roles, form.roleId, isEditing, isCurrentUserPagana])

  /**
   * Aplica uma versão da conta vinda do servidor sobre `base` (a mesma regra
   * da `GavUserPage`). Sem base (primeira hidratação), tudo vem do servidor;
   * com base, rebase: cada campo igual à base passa ao valor do servidor, o
   * editado fica. Campo omitido pela API fica o da base (`accountOf`). A
   * baseline do próximo PATCH — de QUALQUER aba — passa a ser esta versão.
   *
   * Único ponto que escreve `baseline`/`baselineVersion`/
   * `baselinePendingEmail` (e o espelho `baselineState`): o efeito de
   * hidratação e o sucesso de cada PATCH (`patchUser`) passam por aqui.
   */
  const rolesData = rolesQuery.data
  /** O formulário como está agora, lido (não como dependência) pelo rebase. */
  const liveForm = useRef(form)
  useEffect(() => {
    liveForm.current = form
  })
  const applyServerUser = useCallback(
    (user: User, base: UserFormState | null) => {
      const next = accountOf(user, resolveRoleId(user, rolesData), base)
      // Campo editado aqui que o servidor também mudou: a versão não avança,
      // e o próximo PATCH é recusado (409) em vez de sobrescrever o outro
      // administrador em silêncio (PP-240).
      // PP-250: a troca de e-mail pendente entra na comparação (ver
      // `PendingEmailChange`).
      const pending = { previous: baselinePendingEmail.current, next: user.pendingEmail }
      // Calculado UMA vez: o mesmo estado vale para a colisão e para o rebase.
      const pendingState = base ? pendingEmailState(liveForm.current, base, pending) : 'none'
      const collided =
        base !== null && collidesWithServer(liveForm.current, base, next, pendingState)
      baseline.current = next
      baselinePendingEmail.current = user.pendingEmail
      if (!collided) baselineVersion.current = user.version
      // Espelho em estado da MESMA atribuição de `baseline.current`, acima
      // (Tarefa 9) — ver comentário na declaração de `baselineState`.
      setBaselineState(next)
      setForm((current) => (base ? rebaseForm(current, base, next, pendingState) : next))
      if (collided) {
        notify.warning(USER_VERSION_COLLISION_WARNING.title, USER_VERSION_COLLISION_WARNING.body)
      }
    },
    [rolesData],
  )

  /**
   * PP-250: a troca de e-mail pendente foi retirada AQUI ("Cancelar troca"):
   * a pendência de referência passa ao valor novo antes de a conta entrar no
   * cache (`CancelPendingEmailChange`), para o rebase não acusar colisão.
   */
  const beforeCancelledPendingEmail = useCallback((user: User) => {
    baselinePendingEmail.current = user.pendingEmail
  }, [])

  const currentVersion = useCallback(() => baselineVersion.current, [])

  useEffect(() => {
    // Edição: hidrata com o que houver (cache incluso) e faz o rebase a cada
    // versão nova do servidor, sobre a baseline atual. A criação já nasce
    // pronta no `useState`.
    if (!userQuery.data) return
    const fetchedUser = userQuery.data
    if (!fetchedUser.roleId && typeof fetchedUser.role === 'string' && !rolesQuery.isSuccess) return
    applyServerUser(fetchedUser, baseline.current)
  }, [userQuery.data, rolesQuery.isSuccess, applyServerUser])

  // Tarefa 9: aba "Dados do usuário" ou "Permissões" com algo editado e não
  // salvo em relação a `baselineState` (o espelho em estado de
  // `baseline.current`, a última versão hidratada do servidor) — comparado
  // campo a campo, não por referência (o `setForm` de cada tecla cria um
  // objeto novo mesmo sem mudar valor nenhum). Só faz sentido na edição: na
  // criação não há baseline (nasce `null`) e o formulário inteiro ainda não
  // foi salvo por definição.
  const dadosDirty =
    isEditing &&
    baselineState !== null &&
    (form.name !== baselineState.name ||
      form.email !== baselineState.email ||
      form.phone !== baselineState.phone ||
      form.appAccessEnabled !== baselineState.appAccessEnabled ||
      form.isPagana !== baselineState.isPagana ||
      form.isActive !== baselineState.isActive ||
      form.partnerId !== baselineState.partnerId)
  const permissoesDirty =
    isEditing && baselineState !== null && form.roleId !== baselineState.roleId
  const unsavedTabChanges = dadosDirty || permissoesDirty

  // Fechar/recarregar a aba com uma senha a entregar ainda não salva (campo
  // preenchido, gerada ou marcada como temporária — ela não é mostrada de
  // novo) ou com a criação em voo: o navegador pede confirmação. Voltar ou
  // navegar pelo menu pede a mesma coisa (PP-244, dentro do próprio hook) —
  // MAS trocar de aba (Senha ↔ Dados do usuário) não é "sair" por essa razão:
  // o estado mora na casca, não na aba, então uma senha ainda não copiada não
  // se perde trocando de aba.
  //
  // Tarefa 9 acrescenta uma SEGUNDA razão, que vale exatamente ao contrário:
  // Dados/Permissões editados e não salvos (`unsavedTabChanges`) SE perdem ao
  // trocar de aba (não há draft por aba) — mas essa razão não deve alterar o
  // que já valia para trocar de USUÁRIO ou para qualquer navegação que já sai
  // da página (`stripTabSuffix` diferente): isso já tem o próprio aviso do
  // navegador (campo de senha) ou, deliberadamente, nenhum (trocar de usuário
  // já remonta a página do zero — fora do escopo desta tarefa, que é só sobre
  // trocar de ABA). Por isso `shouldBlockTo` decide por ramo: dentro da MESMA
  // base (troca de aba) só `unsavedTabChanges` importa; fora dela (sai da
  // página de verdade), só a razão original (senha/`saving`) importa — nunca
  // os dois juntos (e, na prática, nunca os dois ao mesmo tempo: um exige
  // `!isEditing`, o outro exige `isEditing`).
  const passwordGuardActive =
    !isEditing && ((password.value !== '' && (temporaryPassword || generated)) || saving)
  const allowNextNavigation = useLeaveGuard(
    passwordGuardActive || unsavedTabChanges,
    (nextPathname) =>
      stripTabSuffix(nextPathname) === basePath ? unsavedTabChanges : passwordGuardActive,
    // Mesmo ramo que `shouldBlockTo` usa para decidir SE bloqueia decide
    // também COM QUE TEXTO: trocar de aba (mesma base) é sobre dados não
    // salvos; sair da página de verdade é sobre a senha ainda não copiada.
    (nextPathname) =>
      stripTabSuffix(nextPathname) === basePath
        ? UNSAVED_TAB_CHANGES_MESSAGE
        : LEAVE_CONFIRM_MESSAGE,
  )

  // A MESMA regra pinta o campo e, só na criação, bloqueia o envio.
  function fieldInvalid(field: RequiredField): boolean {
    const validators: Record<RequiredField, boolean> = {
      partnerId: canManageMasterData && !isGavCentral && !form.partnerId,
      name: !form.name.trim(),
      // PP-250: o e-mail é a credencial — obrigatório na criação e válido. Na
      // edição, vazio só na conta legada que nunca teve um. O formato só vale
      // para um endereço NOVO: o já salvo e intocado não vai no PATCH, e um
      // legado fora da regra local (`ana@gav.c`) não pode travar a edição dos
      // outros campos (o mesmo critério do GavUserPage). O mesmo endereço em
      // outra caixa também não é novo: a API grava a mudança só de caixa sem
      // olhar o formato.
      email:
        form.email.trim() === ''
          ? !isEditing || savedEmail !== ''
          : !(isEditing && sameEmail(form.email, savedEmail)) && !isValidEmail(form.email.trim()),
    }
    return validators[field]
  }

  function hasFieldError(field: RequiredField) {
    return (submitAttempted && fieldInvalid(field)) || (field === 'email' && !!emailServerError)
  }

  function inputClassName(field: RequiredField) {
    return `h-12 w-full rounded-xl border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary ${
      hasFieldError(field) ? 'border-red-300 focus:border-red-400' : 'border-border'
    }`
  }

  /**
   * Aba "Dados do usuário": nome, e-mail, telefone, parceiro, acesso ao app,
   * conta Pagana e status. Na EDIÇÃO manda um PATCH só com esses campos
   * (nunca `roleId`: isso é `handleSubmitPermissoes`, Tarefa 6). Na CRIAÇÃO
   * não existe `handleSubmitPermissoes` — este handler continua montando o
   * `POST /users` inteiro (login, senha, roleId incluso), exatamente como
   * sempre fez: a aba "Permissões" na criação só tem o `RoleCard`, sem botão
   * de Salvar próprio.
   */
  async function handleSubmitDados(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Simétrico ao gerador (que não roda durante o envio): com a geração em
    // voo, a senha do campo ainda vai ser trocada pela resposta.
    if (generatingNow.current || operatorScopeUnknown) return
    setSubmitAttempted(true)

    if (isEditing) {
      // Apagar o parceiro mandaria `establishmentId: null`, que a API lê como
      // promover a conta para a central. Aqui a conta troca de
      // estabelecimento, nunca fica sem.
      if (baseline.current?.partnerId && fieldInvalid('partnerId')) {
        notify.error('Erro de validação', 'Selecione o parceiro do usuário.')
        return
      }
    } else {
      // Criação: sem aba "Permissões" própria (seu Salvar só existe na
      // edição), então o perfil ainda é validado aqui. Mesma regra de sempre
      // — na criação `keepsSavedRole` nunca é verdadeiro (não há perfil salvo
      // ainda).
      if (!selectedProfile) {
        notify.error('Erro de validação', 'Selecione um perfil de acesso.')
        return
      }
      // Parceiro (quando o papel exige), nome e e-mail — os mesmos campos que
      // ficam vermelhos. Nada de criar sem parceiro nem sem e-mail (PP-250:
      // é a credencial). Na edição eles só pintam: quem valida é o servidor,
      // e o nome pode ser apagado (`name: null`) — o e-mail não (abaixo).
      if ((['partnerId', 'name', 'email'] as const).some(fieldInvalid)) {
        notify.error('Erro de validação', 'Revise os campos destacados.')
        return
      }
    }

    if (isEditing && emailEditable && fieldInvalid('email')) {
      notify.error('Erro de validação', 'Informe um e-mail válido.')
      return
    }

    const passwordError = isEditing
      ? null
      : createPasswordError(password.value, temporaryPassword, temporaryMinLength)
    if (passwordError) {
      notify.error('Senha inválida', passwordError)
      return
    }

    const targetEstablishmentId = canManageMasterData
      ? isGavCentral
        ? null
        : form.partnerId || null
      : // Operador sem parceiro (central): `null` é o escopo dele, válido.
        operatorEstablishmentId(currentUser)

    if (isEditing && userId) {
      // Só o que o operador mudou desde a hidratação. Um formulário já
      // editado não reidrata com o refetch (para não apagar o que foi
      // digitado); mandar os campos intocados com o valor antigo reverteria
      // em silêncio o que outro admin mudou nesse meio-tempo (ex.: reativar
      // uma conta que ele desativou).
      const original = baseline.current
      if (!original) {
        // Ainda sem os dados deste usuário: nada a comparar, nada a enviar.
        notify.warning('Aguarde', 'Os dados do usuário ainda estão carregando.')
        return
      }
      const originalEstablishmentId = original.partnerId || null
      const nameValue = form.name.trim() || null
      const emailValue = form.email.trim()
      const dadosChanges: UpdateUserInput = {
        ...(form.name.trim() !== original.name.trim() && { name: nameValue }),
        // PP-250: só um endereço de verdade (a credencial nunca vai `null`), e
        // ele não vale na hora — vira `pendingEmail` até ser confirmado.
        ...(emailEditable &&
          emailValue !== '' &&
          emailValue !== original.email.trim() && { email: emailValue }),
        ...((!isEditing || userQuery.data?.phone !== undefined) &&
          form.phone.trim() !== original.phone.trim() && { phone: form.phone.trim() || null }),
        ...(userQuery.data?.appAccessEnabled !== undefined &&
          form.appAccessEnabled !== original.appAccessEnabled && {
            appAccessEnabled: form.appAccessEnabled,
          }),
        // O estabelecimento só vai quando o operador PODE editá-lo (gerencia
        // cadastros) e ele mudou: quem não gerencia nunca move o usuário de
        // escopo. `targetEstablishmentId` depende só de `form.partnerId`
        // (`isGavCentral` é sempre `false` aqui), então isso só acompanha
        // `partnerId` — nunca `roleId`, que é assunto da aba Permissões.
        ...(canManageMasterData &&
          form.partnerId !== original.partnerId &&
          targetEstablishmentId !== originalEstablishmentId && {
            establishmentId: targetEstablishmentId,
          }),
        ...(isCurrentUserPagana &&
          form.isPagana !== original.isPagana && { pagana: form.isPagana }),
        ...(form.isActive !== original.isActive && { active: form.isActive }),
      }
      if (Object.keys(dadosChanges).length === 0) {
        // Nada mudou NESTA aba — mas um perfil trocado e não salvo na aba
        // Permissões (revisão final do PP-287) É uma mudança pendente, só não
        // é desta aba: "Nenhum dado foi alterado" seria enganoso aqui, então
        // aponta para onde a mudança de verdade está.
        if (permissoesDirty) {
          notify.warning(
            'Alteração de perfil não salva',
            'Vá para a aba Permissões e clique em Salvar para aplicar a troca de perfil.',
          )
          return
        }
        // Nada mudou: não há o que mandar (um PATCH vazio só gastaria uma ida).
        // Fica na página: o operador pode ter esperado salvar algo.
        notify.info('Nada a salvar', 'Nenhum dado do usuário foi alterado.')
        return
      }
      // A conta de ANTES do PATCH, para o aviso do e-mail (PP-250/PP-419).
      const emailBefore: EmailBeforeWrite = {
        email: original.email,
        emailVerified: userQuery.data?.emailVerified,
        pendingEmail: baselinePendingEmail.current,
      }
      await runSubmit(async () => {
        const outcome = await patchUser(userId, original, dadosChanges)
        if (outcome.kind === 'failed') return false
        // A sessão acabou com a escrita da própria conta: a tela já é a do
        // login — nada de aviso, cache nem navegação.
        if (outcome.kind === 'sessionEnded') return true
        const { updated } = outcome
        notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
        // PP-250/PP-419: o aviso do e-mail enviado, se houver — troca pendente
        // (para onde o link foi), cadastro numa conta sem e-mail (vale na hora) ou
        // mudança só de caixa (link novo). Ver `emailSaveNotice`.
        const emailNotice = emailSaveNotice(updated, dadosChanges.email, emailBefore)
        if (emailNotice) notify.info(emailNotice.title, emailNotice.description)
        // Revisão final (PP-287): `permissoesDirty` ainda reflete o formulário
        // ANTES deste PATCH (mesmo motivo do comentário abaixo sobre
        // `dadosDirty`) — um `roleId` trocado na aba Permissões e nunca salvo
        // por lá não pode ser descartado em silêncio só porque a aba Dados
        // salvou. Fica na página e avisa, em vez de navegar para `/users`.
        if (permissoesDirty) {
          notify.warning(
            'Alteração de perfil não salva',
            'Vá para a aba Permissões e clique em Salvar para aplicar a troca de perfil.',
          )
          return false
        }
        // Tarefa 9: `dadosDirty` ainda reflete o formulário ANTES deste PATCH
        // (o rebase de `baseline.current` só acontece no efeito de
        // hidratação, no próximo render) — sem isto, o próprio `navigate`
        // abaixo seria pego pelo `confirm` que existe para o operador, não
        // para o código (mesmo motivo do comentário em `use-leave-guard.ts`).
        allowNextNavigation()
        if (mounted.current) navigate('/usuarios')
        return true
      })
      return
    }

    const variables: Parameters<typeof createUser>[0] = {
      // PP-250: sem `login` — a API o copia do e-mail, a credencial (nada de
      // derivar um login do nome).
      // Senha é literal: vai exatamente o que foi digitado/copiado.
      password: password.value,
      roleId: form.roleId,
      name: form.name.trim() || null,
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      // A API só aceita `appAccessEnabled` em conta com estabelecimento (400
      // sem ele): um operador central sem cadastro cria no próprio escopo,
      // que é nulo, e o campo não vai.
      ...(targetEstablishmentId && { appAccessEnabled: form.appAccessEnabled }),
      establishmentId: targetEstablishmentId,
      // Só quando marcado: o campo é opcional no contrato (PP-204) e não deve
      // acoplar toda criação a um back que já o conheça.
      ...(temporaryPassword && { temporaryPassword: true }),
      ...(isCurrentUserPagana && { pagana: form.isPagana }),
    }
    await runSubmit(async () => {
      let created: Awaited<ReturnType<typeof createUser>>
      try {
        created = await createUser(variables)
      } catch (err) {
        if (mounted.current) setEmailServerError(emailFieldErrorOf(err))
        notify.error(
          'Erro ao criar',
          describeApiError(err, {
            byCode: {
              ...COMMON_API_ERROR_MESSAGES,
              ...USER_EMAIL_CODE_MESSAGES,
              ...PROFILE_ASSIGNMENT_CODE_MESSAGES,
              // Em português. O número só quando o gerador já informou o
              // mínimo do servidor; antes disso o padrão local pode não ser o
              // deste ambiente.
              TEMPORARY_PASSWORD_TOO_SHORT:
                serverMinLength !== null
                  ? temporaryPasswordTooShortMessage(serverMinLength)
                  : 'A senha temporária é curta demais para este ambiente. Use "Gerar senha".',
            },
            byStatus: USER_WRITE_STATUS_MESSAGES,
            fallback: 'Não foi possível criar o usuário.',
          }),
        )
        return false
      }
      // Sucesso: a página sai (navegação); o botão segue travado até lá. Uma
      // falha no cache não desfaz a criação nem segura a página.
      try {
        await queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
      } catch {
        // Segue para o aviso de sucesso e a navegação.
      }
      notify.success('Usuário criado', 'O novo usuário foi cadastrado com sucesso.')
      if (!mounted.current) return true
      // O usuário FOI criado: uma resposta sem o formato esperado não pode
      // virar "Erro ao criar" (que convidaria a criar de novo). Volta à lista.
      if (!created || typeof created.id !== 'string') {
        notify.warning(
          'Abra o usuário pela lista',
          'O usuário foi criado, mas a resposta do servidor veio incompleta.',
        )
        allowNextNavigation()
        navigate('/usuarios')
        return true
      }
      // Quem diz se a senha ficou temporária é a RESPOSTA, não o pedido
      // (temporária = tem validade). Com temporária, a página do usuário abre
      // para mostrar o selo; ela faz o GET normal (nada é semeado no cache).
      const markedTemporary = Boolean(created.temporaryPasswordExpiresAt)
      if (variables.temporaryPassword && !markedTemporary) {
        notify.warning(
          'Senha não ficou temporária',
          'O usuário foi criado, mas o servidor não marcou a senha como temporária. Se precisar, gere uma senha temporária na página do usuário.',
        )
      }
      allowNextNavigation()
      navigate(
        markedTemporary || variables.temporaryPassword ? `/usuarios/${created.id}` : '/usuarios',
      )
      return true
    })
  }

  /**
   * Aba "Permissões": só o `roleId`, com PATCH e Salvar próprios — nunca
   * usado na criação (ali o perfil vai junto do `POST /users` em
   * `handleSubmitDados`). Na edição, manter o perfil que a conta já tem
   * (`keepsSavedRole`) é sempre válido, mesmo que ele não esteja entre os
   * oferecidos aqui (um perfil de parceiro criado em /profiles): renomear ou
   * desativar na aba Dados não pode exigir trocá-lo. Desde o PP-367 (main) o
   * perfil governa o usuário: salvo o perfil, as permissões já são as dele,
   * sem ação separada de aplicar concessões — então volta para a lista, como
   * a aba Dados.
   */
  async function handleSubmitPermissoes(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!isEditing || !userId) return
    if (generatingNow.current || operatorScopeUnknown) return
    setSubmitAttempted(true)

    const keepsSavedRole = Boolean(form.roleId) && form.roleId === savedRoleId
    if (!selectedProfile && !keepsSavedRole) {
      notify.error('Erro de validação', 'Selecione um perfil de acesso.')
      return
    }

    const original = baseline.current
    if (!original) {
      // Ainda sem os dados deste usuário: nada a comparar, nada a enviar.
      notify.warning('Aguarde', 'Os dados do usuário ainda estão carregando.')
      return
    }

    const permissoesChanges: UpdateUserInput = {
      ...(!isEditingSelf && form.roleId !== original.roleId && { roleId: form.roleId }),
    }
    if (Object.keys(permissoesChanges).length === 0) {
      // Nada mudou: não há o que mandar (um PATCH vazio só gastaria uma ida).
      notify.info('Nada a salvar', 'Nenhum dado do usuário foi alterado.')
      return
    }

    await runSubmit(async () => {
      // Mesmo caminho do PATCH da aba Dados: `version` (PP-240), 409 de
      // versão, própria conta e rebase da resposta (`patchUser`).
      const outcome = await patchUser(userId, original, permissoesChanges)
      if (outcome.kind === 'failed') return false
      if (outcome.kind === 'sessionEnded') return true
      notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
      // O perfil governa as concessões (PP-367): as abas Concessões/Histórico
      // precisam reler. Uma falha no cache não desfaz o PATCH.
      void queryClient.invalidateQueries({ queryKey: userGrantsKey(userId) }).catch(() => {})
      // O espelho do aviso da aba Dados (revisão do sync T27): `dadosDirty`
      // ainda reflete o formulário ANTES deste PATCH — um nome/telefone/status
      // editado na aba Dados e nunca salvo não pode ser descartado em silêncio
      // só porque o perfil salvou. Fica na página e avisa.
      if (dadosDirty) {
        notify.warning(
          'Alteração nos dados não salva',
          'Vá para a aba Dados do usuário e clique em Salvar para aplicar as outras alterações.',
        )
        return false
      }
      // Mesmo motivo da aba Dados: o `navigate` não pode cair no `confirm` de
      // saída.
      allowNextNavigation()
      if (mounted.current) navigate('/usuarios')
      return true
    })
  }

  /**
   * O PATCH de usuário desta página — o MESMO para as duas abas que salvam
   * (`handleSubmitDados`, `handleSubmitPermissoes`), para que concorrência
   * otimista, própria conta e rebase valham por igual em qualquer escrita:
   *
   * - `version` (PP-240) vai SÓ quando o PATCH de fato sai: é a precondição do
   *   envio, não um campo alterado — não decide se há algo a salvar nem entra
   *   na base do rebase (`baseAfterWrite` usa `changes`).
   * - A própria conta: a escrita pode revogar a sessão de quem salva (PP-180 —
   *   estabelecimento, `pagana` retirado, desativação). Quem decide é o
   *   servidor: o provider roda o PATCH sob a trava e pergunta ao `/auth/me`
   *   em seguida. Encerrada (`sessionEnded`), a tela já é a do login com o
   *   aviso — quem chama não faz nada de cache, aviso ou navegação, que
   *   mandariam o token revogado.
   * - Falha: fim de sessão (silêncio) ou resposta perdida na própria conta
   *   (aviso + releitura) via `handleOwnWriteError`; senão o erro do campo
   *   e-mail, a releitura do 409 de versão (`handleUserVersionConflict`, sem
   *   limpar o que foi digitado) e o aviso de sempre.
   * - Sucesso: cancela um GET do detalhe em voo (traria a conta de ANTES do
   *   PATCH), põe a resposta no cache e faz o rebase dela sobre o que foi
   *   ENVIADO (`baseAfterWrite`, o mesmo da `GavUserPage`) — a `version` nova
   *   passa a ser a do próximo salvamento de qualquer aba.
   */
  async function patchUser(
    targetUserId: string,
    original: UserFormState,
    changes: UpdateUserInput,
  ): Promise<{ kind: 'failed' } | { kind: 'sessionEnded' } | { kind: 'saved'; updated: User }> {
    const version = baselineVersion.current
    const body: UpdateUserInput = version === undefined ? changes : { ...changes, version }
    // O `try` cobre só o PATCH: o que vem depois não é "Erro ao atualizar".
    let updated: User
    try {
      if (isEditingSelf) {
        const outcome = await writeOwnAccount((lock) => updateUser(targetUserId, body, lock), {
          deactivates: changes.active === false,
        })
        if (outcome.sessionEnded) return { kind: 'sessionEnded' }
        updated = outcome.result
      } else {
        updated = await updateUser(targetUserId, body)
      }
    } catch (err) {
      if (
        handleOwnWriteError(err, {
          isSelf: isEditingSelf,
          userId: targetUserId,
          queryClient,
          title: 'Erro ao atualizar',
        })
      ) {
        return { kind: 'failed' }
      }
      if (mounted.current) setEmailServerError(emailFieldErrorOf(err))
      handleUserVersionConflict(queryClient, targetUserId, err)
      notify.error(
        'Erro ao atualizar',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            ...USER_EMAIL_CODE_MESSAGES,
            ...USER_WRITE_CODE_MESSAGES,
            ...PROFILE_ASSIGNMENT_CODE_MESSAGES,
            // PP-504: trocar o perfil deixaria uma adicional ativa sem pré-requisito.
            ...profileSwitchErrorMessages(err, permissionLabelOf),
          },
          byStatus: USER_WRITE_STATUS_MESSAGES,
          fallback: 'Não foi possível atualizar os dados do usuário.',
        }),
      )
      return { kind: 'failed' }
    }
    // O PATCH valeu: uma falha no cache não desfaz isso nem segura a página
    // (a lista se refaz na próxima visita).
    try {
      await queryClient.cancelQueries({
        queryKey: queryKeys.users.detail(targetUserId),
        exact: true,
      })
      queryClient.setQueryData(queryKeys.users.detail(targetUserId), updated)
      applyServerUser(updated, baseAfterWrite(original, form, changes))
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
    } catch {
      // Segue para o aviso de sucesso.
    }
    return { kind: 'saved', updated }
  }

  /**
   * UMA trava de envio (ref) para a lógica e `saving` para a UI, mantidas do
   * clique até a navegação: um segundo Enter durante o envio OU durante o
   * invalidate da lista não manda de novo. Soltas só quando a chamada
   * principal (POST/PATCH) falha (`run` devolve `false`); depois do sucesso
   * ficam presas — a página navega, e reenviar criaria/alteraria de novo.
   */
  async function runSubmit(run: () => Promise<boolean>) {
    if (submitting.current) return
    submitting.current = true
    setSaving(true)
    const succeeded = await run()
    if (!succeeded && mounted.current) {
      submitting.current = false
      setSaving(false)
    }
  }

  if (isEditing && userQuery.isPending) return <p role="status">Carregando usuário...</p>
  if (isEditing && userQuery.isError && !userQuery.data)
    return <p role="alert">Não foi possível carregar o usuário.</p>

  const tabs = [
    { to: basePath || '/', label: 'Dados do usuário', end: true },
    // `isEditingSelf` não esconde a aba: quem edita a própria conta vê o
    // aviso embutido do `UserPasswordActions` em vez da aba desaparecer.
    { to: `${basePath}/senha`, label: 'Senha' },
    { to: `${basePath}/permissoes`, label: 'Permissões' },
    // Só quem gerencia usuários concede/revoga; sem conta ainda (criação) não
    // há concessões a mostrar. Mesma condição para o histórico (Tarefa 8):
    // ele reusa o MESMO `UserGrantsPanel`, só com `variant: 'history'`.
    ...(isEditing && hasPermission('canManageUsers')
      ? [
          { to: `${basePath}/concessoes`, label: 'Concessões' },
          { to: `${basePath}/historico`, label: 'Histórico de concessões' },
        ]
      : []),
  ]

  const outletContext: UserOutletContext = {
    isEditing,
    canManageMasterData,
    isCurrentUserPagana,
    isEditingSelf,
    operatorScopeUnknown,
    form,
    setForm,
    submitAttempted,
    hasFieldError,
    inputClassName,
    userQuery,
    userEstablishmentName,
    emailEditable,
    emailServerError,
    setEmailServerError,
    currentVersion,
    beforeCancelledPendingEmail,
    saving,
    generating,
    savedRoleId,
    currentProfile,
    roles,
    rolesQuery,
    handleSubmitDados,
    handleSubmitPermissoes,
    password,
    setPassword,
    passwordVisible,
    setPasswordVisible,
    temporaryPassword,
    setTemporaryPassword,
    temporaryMinLength,
    handleGeneratePassword,
    generated,
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <Link
          to="/usuarios"
          className="inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para usuários
        </Link>
      </div>

      {/* PP-98: trilha e título pelo `PageHeader`, como as outras páginas. */}
      <div className="mb-8">
        <PageHeader
          breadcrumb={[
            { label: 'Início', to: '/' },
            { label: 'Administração' },
            { label: 'Usuários', to: '/usuarios' },
            { label: isEditing ? 'Editar usuário' : 'Novo usuário' },
          ]}
          title={isEditing ? 'Editar usuário' : 'Novo usuário'}
          subtitle={
            isEditing
              ? 'Atualize os dados, perfil e status do usuário.'
              : 'Cadastre um usuário para acesso ao parceiro.'
          }
        />
      </div>

      <nav
        aria-label="Abas do usuário"
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `whitespace-nowrap border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-wider transition-colors ${
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-text-muted hover:text-text-base'
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route element={<Outlet context={outletContext} />}>
          <Route index element={<UserDadosTab />} />
          <Route path="senha" element={<UserSenhaTab />} />
          <Route path="permissoes" element={<UserPermissoesTab />} />
          {isEditing && <Route path="concessoes" element={<UserConcessoesTab />} />}
          {isEditing && <Route path="historico" element={<UserHistoricoTab />} />}
        </Route>
      </Routes>
    </div>
  )
}
