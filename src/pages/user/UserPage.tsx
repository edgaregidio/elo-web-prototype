import { useEffect, useRef, useState } from 'react'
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
import { isPartnerRole } from '../../features/roles/types/role.types'
import type { Role } from '../../features/roles/types/role.types'
import { resolveRoleId } from '../../features/users/resolve-role-id'
import { listRoles } from '../../features/roles/api/roles-api'
import {
  createUser,
  generateCandidatePassword,
  getUser,
  updateUser,
} from '../../features/users/api/users-api'
import { useLeaveGuard } from '../../hooks/use-leave-guard'
import { useMountedRef } from '../../hooks/use-mounted-ref'
import {
  TEMPORARY_PASSWORD_MIN_LENGTH,
  temporaryPasswordTooShortMessage,
} from '../../features/users/temporary-password'
import { passwordLength } from '../../lib/password-length'
import { PASSWORD_MIN_LENGTH } from '../../features/auth/password-rules'
import { USER_ACCESS_STATUS_MESSAGES } from '../../features/users/user-errors'
import { queryKeys } from '../../lib/query/query-keys'
import { usePermission } from '../../features/auth/hooks/use-permission'
import type { User as AuthUser } from '../../features/auth/types/auth.types'
import type { User } from '../../features/users/types/user.types'
import { notify } from '../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import { UserDadosTab } from './tabs/UserDadosTab'
import { UserSenhaTab } from './tabs/UserSenhaTab'
import { UserPermissoesTab } from './tabs/UserPermissoesTab'
import { UserConcessoesTab } from './tabs/UserConcessoesTab'
import { UserHistoricoTab } from './tabs/UserHistoricoTab'

export type RequiredField = 'partnerId' | 'name' | 'email'

/** A senha da criação e de onde ela veio: "Gerar" põe `generated`; QUALQUER edição do operador vira `typed`. */
export interface PasswordState {
  source: 'generated' | 'typed'
  value: string
}

export interface UserFormState {
  partnerId: string
  name: string
  email: string
  phone: string
  appAccessEnabled: boolean
  roleId: string
  isPagana: boolean
  isActive: boolean
}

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
  saving: boolean
  generating: boolean
  savedRoleId: string | undefined
  roles: Role[]
  rolesQuery: UseQueryResult<Role[]>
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

/**
 * Como o `@IsEmail` do servidor no essencial: o último rótulo (TLD) tem 2+
 * caracteres de letra, dígito ou hífen e começa por letra — o que inclui o
 * punycode (`xn--...`).
 */
function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.\p{L}[\p{L}\d-]+$/u.test(email)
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
 * POST e PATCH de usuário recusam do mesmo jeito (users.controller): 409 é
 * SEMPRE "login já em uso" — o único conflito da rota —, 400 sem `code` é
 * validação do corpo (DTO, perfil ou estabelecimento desconhecido), 403 é
 * permissão/escopo.
 */
const USER_WRITE_STATUS_MESSAGES = {
  409: 'Este login (e-mail) já está em uso por outro usuário.',
  400: 'Revise os dados informados.',
  ...USER_ACCESS_STATUS_MESSAGES,
} as const

/**
 * A regra da senha da criação, num lugar só (submit, borda vermelha e
 * gerador): tamanho por `passwordLength`, como o voucher-api conta; a senha vai literal (sem
 * trim), então espaço ou quebra de linha nas pontas é recusado em vez de
 * aparado em silêncio. `null` = senha aceitável.
 */
export function createPasswordError(
  password: string,
  temporary: boolean,
  temporaryMinLength: number,
): string | null {
  const length = passwordLength(password)
  if (length < PASSWORD_MIN_LENGTH) {
    return `Informe uma senha válida com no mínimo ${PASSWORD_MIN_LENGTH} caracteres.`
  }
  if (/^\s|\s$/.test(password)) return 'A senha não pode começar nem terminar com espaço.'
  if (temporary && length < temporaryMinLength) {
    return temporaryPasswordTooShortMessage(temporaryMinLength)
  }
  return null
}

/** Estabelecimento do operador logado (as duas formas do perfil). */
export function operatorEstablishmentId(user: AuthUser | null | undefined): string | null {
  return user?.establishment?.id ?? user?.establishmentId ?? null
}

// As abas desta casca são sufixos fixos e conhecidos do próprio pathname
// (`/senha` aqui; Tarefas 6-8 acrescentam os seus). `UserFormRoute`
// (`routes.tsx`) usa a mesma lista para a `key` de remontagem — duplicado de
// propósito (são dois módulos sem uma dependência natural entre si), mas
// documentado nos dois lados: uma aba nova entra nos DOIS lugares.
const TAB_SUFFIXES = ['/senha', '/permissoes', '/concessoes', '/historico']

/**
 * O pathname sem o sufixo de aba, se houver um — a base estável da página.
 * Exportado para `routes.tsx` (`UserFormRoute`): a `key` que remonta a
 * página por contexto usa a MESMA base, senão trocar de aba durante a
 * criação remontaria `UserPage` do zero (ver o comentário lá).
 */
export function stripTabSuffix(pathname: string): string {
  const suffix = TAB_SUFFIXES.find((candidate) => pathname.endsWith(candidate))
  return (suffix ? pathname.slice(0, pathname.length - suffix.length) : pathname).replace(
    /\/$/,
    '',
  )
}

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

  const isEditingSelf = isEditing && userId === currentUser?.id
  // Quem não gerencia cadastros cria/edita no PRÓPRIO escopo: sem o perfil
  // do operador ainda, não há escopo a enviar (nada de `null` por falta de
  // dados). Salvar fica travado até ele chegar.
  const operatorScopeUnknown = !canManageMasterData && !currentUser

  const rolesQuery = useQuery({
    queryKey: queryKeys.roles.list(),
    queryFn: listRoles,
  })

  const roles = (rolesQuery.data ?? []).filter(isPartnerRole)

  const userQuery = useQuery({
    queryKey: queryKeys.users.detail(userId ?? ''),
    queryFn: () => getUser(userId!),
    enabled: isEditing,
  })

  const emailEditable =
    !isEditing ||
    (userQuery.isSuccess && userQuery.data.email !== undefined && !userQuery.data.email?.trim())
  const savedRoleId = resolveRoleId(userQuery.data, rolesQuery.data)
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
    if (roles.length > 0 && !form.roleId && !isEditing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing derived-state pattern, out of scope for the CI-gate task (2026-08-25); tracked as follow-up debt
      setForm((prev) => ({ ...prev, roleId: roles[0].id }))
    }
  }, [roles, form.roleId, isEditing])

  useEffect(() => {
    // Edição: hidrata com o que houver (cache incluso) e faz o rebase a cada
    // versão nova do servidor. A criação já nasce pronta no `useState`.
    if (!userQuery.data) return
    const fetchedUser = userQuery.data
    if (!fetchedUser.roleId && typeof fetchedUser.role === 'string' && !rolesQuery.isSuccess) return
    const extractedRoleId = resolveRoleId(fetchedUser, rolesQuery.data)

    const hydrated: UserFormState = {
      partnerId: fetchedUser.establishment?.id ?? fetchedUser.establishmentId ?? '',
      name: fetchedUser.name ?? fetchedUser.login,
      email: fetchedUser.email ?? '',
      phone: fetchedUser.phone ?? '',
      appAccessEnabled: fetchedUser.appAccessEnabled ?? true,
      roleId: extractedRoleId ?? '',
      isPagana: Boolean(fetchedUser.pagana),
      isActive: fetchedUser.active,
    }
    // Rebase: cada campo que o operador não mudou em relação à base anterior
    // passa para o valor novo do servidor; o que ele editou fica. Primeira
    // hidratação deste usuário: tudo vem do servidor.
    const previous = baseline.current
    baseline.current = hydrated
    // Espelho em estado da MESMA atribuição de `baseline.current`, acima —
    // não dado derivável do `form`/render atual (é a baseline do SERVIDOR,
    // só muda quando uma hidratação nova chega), então não há como virar
    // estado derivado sem o próprio `ref`. Ver comentário na declaração de
    // `baselineState`.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- espelha a ref acima (Tarefa 9)
    setBaselineState(hydrated)
    setForm((current) => (previous ? rebaseForm(current, previous, hydrated) : hydrated))
  }, [userQuery.data, rolesQuery.data, rolesQuery.isSuccess])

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
  )

  // A MESMA regra pinta o campo e, só na criação, bloqueia o envio.
  function fieldInvalid(field: RequiredField): boolean {
    const validators: Record<RequiredField, boolean> = {
      partnerId: canManageMasterData && !isGavCentral && !form.partnerId,
      name: !form.name.trim(),
      // E-mail é opcional (o login sai do nome), mas, se informado, válido.
      email: form.email.trim() !== '' && !isValidEmail(form.email.trim()),
    }
    return validators[field]
  }

  function hasFieldError(field: RequiredField) {
    return submitAttempted && fieldInvalid(field)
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
      // ficam vermelhos. Nada de criar sem parceiro nem derivar login vazio.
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
      const emailValue = form.email.trim() || null
      const dadosChanges: Parameters<typeof updateUser>[1] = {
        ...(form.name.trim() !== original.name.trim() && { name: nameValue }),
        ...(emailEditable && form.email.trim() !== original.email.trim() && { email: emailValue }),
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
        // Nada mudou: não há o que mandar (um PATCH vazio só gastaria uma ida).
        // Fica na página: o operador pode ter esperado salvar algo.
        notify.info('Nada a salvar', 'Nenhum dado do usuário foi alterado.')
        return
      }
      await runSubmit(async () => {
        // O `try` cobre só o PATCH: o que vem depois não é "Erro ao atualizar".
        let updated: Awaited<ReturnType<typeof updateUser>>
        try {
          updated = await updateUser(userId, dadosChanges)
        } catch (err) {
          notify.error(
            'Erro ao atualizar',
            describeApiError(err, {
              byCode: COMMON_API_ERROR_MESSAGES,
              byStatus: USER_WRITE_STATUS_MESSAGES,
              fallback: 'Não foi possível atualizar os dados do usuário.',
            }),
          )
          return false
        }
        // O PATCH valeu: uma falha no cache não desfaz isso nem segura a
        // página (a lista se refaz na próxima visita).
        try {
          queryClient.setQueryData(queryKeys.users.detail(userId), updated)
          await queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
        } catch {
          // Segue para o aviso de sucesso e a navegação.
        }
        notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
        // Tarefa 9: `dadosDirty` ainda reflete o formulário ANTES deste PATCH
        // (o rebase de `baseline.current` só acontece no efeito de
        // hidratação, no próximo render) — sem isto, o próprio `navigate`
        // abaixo seria pego pelo `confirm` que existe para o operador, não
        // para o código (mesmo motivo do comentário em `use-leave-guard.ts`).
        allowNextNavigation()
        if (mounted.current) navigate('/users')
        return true
      })
      return
    }

    const variables: Parameters<typeof createUser>[0] = {
      login: form.email.trim() || form.name.trim().toLowerCase().replace(/\s+/g, '.'),
      // Senha é literal: vai exatamente o que foi digitado/copiado.
      password: password.value,
      roleId: form.roleId,
      name: form.name.trim() || null,
      email: form.email.trim() || null,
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
        notify.error(
          'Erro ao criar',
          describeApiError(err, {
            byCode: {
              ...COMMON_API_ERROR_MESSAGES,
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
        navigate('/users')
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
        markedTemporary || variables.temporaryPassword ? `/users/${created.id}/edit` : '/users',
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
   * desativar na aba Dados não pode exigir trocá-lo. Como só este handler
   * manda `roleId`, o PATCH que ele dispara mostra, em caso de sucesso, o
   * aviso de que as concessões do perfil continuam as anteriores até a ação
   * separada de aplicá-las (Tarefa 7) — por isso nunca navega para `/users`.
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

    const permissoesChanges: Parameters<typeof updateUser>[1] = {
      ...(!isEditingSelf && form.roleId !== original.roleId && { roleId: form.roleId }),
    }
    if (Object.keys(permissoesChanges).length === 0) {
      // Nada mudou: não há o que mandar (um PATCH vazio só gastaria uma ida).
      notify.info('Nada a salvar', 'Nenhum dado do usuário foi alterado.')
      return
    }

    await runSubmit(async () => {
      // O `try` cobre só o PATCH: o que vem depois não é "Erro ao atualizar".
      let updated: Awaited<ReturnType<typeof updateUser>>
      try {
        updated = await updateUser(userId, permissoesChanges)
      } catch (err) {
        notify.error(
          'Erro ao atualizar',
          describeApiError(err, {
            byCode: COMMON_API_ERROR_MESSAGES,
            byStatus: USER_WRITE_STATUS_MESSAGES,
            fallback: 'Não foi possível atualizar os dados do usuário.',
          }),
        )
        return false
      }
      // O PATCH valeu: uma falha no cache não desfaz isso nem segura a
      // página (a lista se refaz na próxima visita).
      try {
        queryClient.setQueryData(queryKeys.users.detail(userId), updated)
        await queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
      } catch {
        // Segue para o aviso de sucesso.
      }
      notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
      if (mounted.current) {
        // As concessões do perfil salvo são aplicadas numa ação separada
        // (Tarefa 7, `UserConcessoesTab`): até lá, as permissões efetivas do
        // usuário continuam as anteriores. Fica na página (não navega) —
        // quem salvou o perfil ainda tem essa ação pendente.
        notify.warning(
          'Usuário atualizado',
          'As concessões do perfil salvo são aplicadas em uma ação separada: até lá, as permissões do usuário continuam as anteriores.',
        )
      }
      return false
    })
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
    saving,
    generating,
    savedRoleId,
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

      <nav aria-label="Abas do usuário" className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `whitespace-nowrap border-b-2 px-4 py-3 text-xs font-black uppercase tracking-widest transition-colors ${
                isActive ? 'border-primary text-primary' : 'border-transparent text-text-muted hover:text-text-base'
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
