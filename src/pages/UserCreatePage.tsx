import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Copy, Sparkles, X } from 'lucide-react'
import { RoleCard } from '../components/common/users/RoleCard'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { PasswordInput } from '../components/common/PasswordInput'
import { PASSWORD_MIN_LENGTH } from '../features/auth/password-rules'
// import { PermissionSwitch } from '../components/common/users/PermissionSwitch'
// import { MOCK_USER_PERMISSIONS } from '../mocks/userPermissionsMock'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { isPartnerRole } from '../features/roles/types/role.types'
import { resolveRoleId } from '../features/users/resolve-role-id'
import { listRoles } from '../features/roles/api/roles-api'
import {
  createUser,
  generateCandidatePassword,
  getUser,
  grantUserProfile,
  updateUser,
} from '../features/users/api/users-api'
import { UserPasswordActions } from '../features/users/components/UserPasswordActions'
import { copySecret } from '../features/users/copy-secret'
import { useLeaveGuard } from '../hooks/use-leave-guard'
import { useMountedRef } from '../hooks/use-mounted-ref'
import {
  TEMPORARY_PASSWORD_MIN_LENGTH,
  temporaryPasswordTooShortMessage,
  TEMPORARY_PASSWORD_TTL_LONG,
} from '../features/users/temporary-password'
import { passwordLength } from '../lib/password-length'
import {
  USER_ACCESS_STATUS_MESSAGES,
  USER_EMAIL_CODE_MESSAGES,
  emailFieldErrorOf,
  pendingEmailNotice,
} from '../features/users/user-errors'
import { PendingEmailNotice } from '../features/users/components/PendingEmailNotice'
import { CancelPendingEmailChange } from '../features/users/components/CancelPendingEmailChange'
import { isValidEmail } from '../lib/email'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'
import { useAuth } from '../features/auth/context/use-auth'
import { EmailVerifiedBadge } from '../features/auth/components/EmailVerifiedBadge'
import { sameUserId } from '../features/users/same-user-id'
import { handleOwnWriteError } from '../features/users/own-write-error'
import { collidesWithServer, rebaseForm } from '../features/users/rebase-form'
import {
  handleUserVersionConflict,
  USER_VERSION_COLLISION_WARNING,
  USER_WRITE_CODE_MESSAGES,
} from '../features/users/user-version-conflict'
import { baseAfterWrite } from '../features/users/base-after-write'
import type { User } from '../features/users/types/user.types'
import { accountOf, type UserAccountFields } from '../features/users/account-of'
import type { User as AuthUser } from '../features/auth/types/auth.types'
import { notify } from '../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'

type RequiredField = 'partnerId' | 'name' | 'email'

type UserFormState = UserAccountFields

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
 * A regra da senha da criação, num lugar só (submit, borda vermelha e
 * gerador): tamanho por `passwordLength`, como o voucher-api conta; a senha vai literal (sem
 * trim), então espaço ou quebra de linha nas pontas é recusado em vez de
 * aparado em silêncio. `null` = senha aceitável.
 */
function createPasswordError(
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
function operatorEstablishmentId(user: AuthUser | null | undefined): string | null {
  return user?.establishment?.id ?? user?.establishmentId ?? null
}

/**
 * Criação e edição de usuário. A rota monta UMA instância por contexto
 * (`key` = id do usuário ou caminho da criação, ver `routes.tsx`): trocar de
 * usuário ou de modo remonta a página, então nada de um formulário sobra no
 * outro e nenhum reset manual é preciso.
 */
export default function UserCreatePage() {
  const { userId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEditing = Boolean(userId)
  const { user: currentUser, hasPermission, isPagana: isCurrentUserPagana } = usePermission()
  const { writeOwnAccount } = useAuth()
  const canManageMasterData = hasPermission('canManageMasterData')
  // Quem não gerencia cadastros não escolhe parceiro: `form.partnerId` nem é
  // usado (o envio e a exibição usam o estabelecimento do operador).
  const [form, setForm] = useState<UserFormState>(createEmptyUserForm)
  const [submitAttempted, setSubmitAttempted] = useState(false)
  // A senha da criação e de onde ela veio: "Gerar" põe `generated`; QUALQUER
  // edição do operador vira `typed`.
  const [password, setPassword] = useState<{ source: 'generated' | 'typed'; value: string }>({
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
  // O formulário como o servidor o descreve na última hidratação: o PATCH
  // manda só o que o operador mudou em relação a ele (ver `handleSubmit`).
  const baseline = useRef<UserFormState | null>(null)
  /**
   * Concorrência otimista (PP-240): a `version` que o próximo PATCH leva. Só
   * avança junto com a baseline quando a versão nova do servidor não colide
   * com o que foi editado aqui (`collidesWithServer`).
   */
  const baselineVersion = useRef<number | undefined>(undefined)
  /** O `pendingEmail` da mesma versão da baseline (PP-250). */
  const baselinePendingEmail = useRef<string | null | undefined>(undefined)

  const isEditingSelf = isEditing && sameUserId(userId, currentUser?.id)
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
  const selectedProfile = roles.find((role) => role.id === form.roleId)
  const [granting, setGranting] = useState(false)
  const grantInFlight = useRef(false)

  async function applyProfile() {
    if (!canApplyProfile || grantInFlight.current || submitting.current) return
    grantInFlight.current = true
    setGranting(true)
    try {
      await grantUserProfile(userId!, form.roleId)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId!) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() }),
      ])
      notify.success(
        'Concessões aplicadas',
        'O usuário passou a ter exatamente as permissões do perfil salvo.',
      )
    } catch (error) {
      notify.error(
        'Erro ao aplicar concessões',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_PREREQUISITE_MISSING:
              'Faltam permissões necessárias para aplicar este perfil.',
          },
          byStatus: {
            ...USER_ACCESS_STATUS_MESSAGES,
            409: 'Há um conflito de permissões. Revise as concessões do usuário.',
            400: 'O perfil não possui permissões válidas para aplicar.',
          },
          fallback: 'Não foi possível aplicar as permissões do perfil.',
        }),
      )
    } finally {
      grantInFlight.current = false
      if (mounted.current) setGranting(false)
    }
  }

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
  const canApplyProfile =
    isEditing &&
    userQuery.data !== undefined &&
    !isEditingSelf &&
    savedRoleId === form.roleId &&
    Boolean(selectedProfile) &&
    !saving &&
    !granting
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

  /**
   * Aplica uma versão da conta vinda do servidor sobre `base` (a mesma regra
   * da `GavUserPage`). Sem base (primeira hidratação), tudo vem do servidor;
   * com base, rebase: cada campo igual à base passa ao valor do servidor, o
   * editado fica. Campo omitido pela API fica o da base (`accountOf`). A
   * baseline do próximo PATCH passa a ser esta versão.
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
      const collided =
        base !== null &&
        collidesWithServer(liveForm.current, base, next, {
          previous: baselinePendingEmail.current,
          next: user.pendingEmail,
        })
      baseline.current = next
      baselinePendingEmail.current = user.pendingEmail
      if (!collided) baselineVersion.current = user.version
      setForm((current) => (base ? rebaseForm(current, base, next) : next))
      if (collided) {
        notify.warning(USER_VERSION_COLLISION_WARNING.title, USER_VERSION_COLLISION_WARNING.body)
      }
    },
    [rolesData, setForm],
  )

  /**
   * PP-250: a troca de e-mail pendente foi retirada ("Cancelar troca"). A
   * resposta é a conta sem `pendingEmail` e com a `version` nova: entra no
   * cache e o efeito de hidratação a aplica como qualquer versão nova. A
   * pendência de referência passa antes ao valor novo — a retirada foi feita
   * AQUI, não é a troca de outro administrador colidindo com o campo.
   */
  const applyCancelledPendingEmail = useCallback(
    async (user: User) => {
      baselinePendingEmail.current = user.pendingEmail
      await queryClient.cancelQueries({ queryKey: queryKeys.users.detail(user.id), exact: true })
      queryClient.setQueryData(queryKeys.users.detail(user.id), user)
    },
    [queryClient],
  )

  useEffect(() => {
    // Edição: hidrata com o que houver (cache incluso) e faz o rebase a cada
    // versão nova do servidor, sobre a baseline atual. A criação já nasce
    // pronta no `useState`.
    if (!userQuery.data) return
    const fetchedUser = userQuery.data
    if (!fetchedUser.roleId && typeof fetchedUser.role === 'string' && !rolesQuery.isSuccess) return
    applyServerUser(fetchedUser, baseline.current)
  }, [userQuery.data, rolesQuery.isSuccess, applyServerUser])

  // Fechar/recarregar a aba com uma senha a entregar ainda não salva (campo
  // preenchido, gerada ou marcada como temporária — ela não é mostrada de
  // novo) ou com a criação em voo: o navegador pede confirmação. Voltar ou
  // navegar pelo menu pede a mesma coisa (PP-244, dentro do próprio hook).
  const allowNextNavigation = useLeaveGuard(
    !isEditing && ((password.value !== '' && (temporaryPassword || generated)) || saving),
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
      // outros campos (o mesmo critério do GavUserPage).
      email:
        form.email.trim() === ''
          ? !isEditing || savedEmail !== ''
          : !(isEditing && form.email.trim() === savedEmail) && !isValidEmail(form.email.trim()),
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

  function sectionClassName(hasError: boolean) {
    return `rounded-3xl border bg-card p-8 shadow-sm transition-all ${
      submitAttempted && hasError ? 'border-red-200' : 'border-border'
    }`
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Simétrico ao gerador (que não roda durante o envio): com a geração em
    // voo, a senha do campo ainda vai ser trocada pela resposta.
    if (generatingNow.current || operatorScopeUnknown || grantInFlight.current) return
    setSubmitAttempted(true)

    // Na edição, manter o perfil que a conta já tem é sempre válido, mesmo
    // que ele não esteja entre os oferecidos aqui (um perfil de parceiro
    // criado em /profiles): renomear ou desativar não pode exigir trocá-lo.
    const keepsSavedRole = isEditing && Boolean(form.roleId) && form.roleId === savedRoleId
    if (!selectedProfile && !keepsSavedRole) {
      notify.error('Erro de validação', 'Selecione um perfil de acesso.')
      return
    }

    // Apagar o parceiro mandaria `establishmentId: null`, que a API lê como
    // promover a conta para a central. Aqui a conta troca de estabelecimento,
    // nunca fica sem.
    if (isEditing && baseline.current?.partnerId && fieldInvalid('partnerId')) {
      notify.error('Erro de validação', 'Selecione o parceiro do usuário.')
      return
    }

    // Criação: parceiro (quando o papel exige), nome e e-mail — os mesmos
    // campos que ficam vermelhos. Nada de criar sem parceiro nem sem e-mail
    // (PP-250: é a credencial). Na edição eles só pintam: quem valida é o
    // servidor, e o nome pode ser apagado (`name: null`, como o PATCH
    // documenta) — o e-mail não (abaixo).
    if (!isEditing && (['partnerId', 'name', 'email'] as const).some(fieldInvalid)) {
      notify.error('Erro de validação', 'Revise os campos destacados.')
      return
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
      const changes: Parameters<typeof updateUser>[1] = {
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
        ...(!isEditingSelf && form.roleId !== original.roleId && { roleId: form.roleId }),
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
      // `version` vai SÓ quando o PATCH de fato sai (PP-240): é a precondição
      // do envio, não um campo alterado, então não decide se há algo a salvar
      // nem entra na base do rebase (`baseAfterWrite` usa `changes`).
      const version = baselineVersion.current
      const body: Parameters<typeof updateUser>[1] =
        version === undefined ? changes : { ...changes, version }
      await runSubmit(async () => {
        // O `try` cobre só o PATCH: o que vem depois não é "Erro ao atualizar".
        let updated: Awaited<ReturnType<typeof updateUser>>
        try {
          if (isEditingSelf) {
            // A própria conta: a escrita pode revogar a sessão de quem salva
            // (PP-180 — estabelecimento, `pagana` retirado, desativação). Quem
            // decide é o servidor: o provider roda o PATCH sob a trava e
            // pergunta ao `/auth/me` em seguida. Encerrada, a tela já é a do
            // login com o aviso — nada de cache nem navegação, que mandariam
            // o token revogado.
            const outcome = await writeOwnAccount((lock) => updateUser(userId, body, lock), {
              deactivates: changes.active === false,
            })
            if (outcome.sessionEnded) return true
            updated = outcome.result
          } else {
            updated = await updateUser(userId, body)
          }
        } catch (err) {
          // Fim de sessão (silêncio) ou resposta perdida na própria conta
          // (aviso + releitura, que o rebase aplica): ver `handleOwnWriteError`.
          if (
            handleOwnWriteError(err, {
              isSelf: isEditingSelf,
              userId,
              queryClient,
              title: 'Erro ao atualizar',
            })
          ) {
            return false
          }
          if (mounted.current) setEmailServerError(emailFieldErrorOf(err))
          // PP-240: outro administrador salvou entre a leitura e este PATCH.
          // Não limpa o que foi digitado: relê a conta, e o rebase leva a
          // `version` nova para o próximo salvamento.
          handleUserVersionConflict(queryClient, userId, err)
          notify.error(
            'Erro ao atualizar',
            describeApiError(err, {
              byCode: {
                ...COMMON_API_ERROR_MESSAGES,
                ...USER_EMAIL_CODE_MESSAGES,
                ...USER_WRITE_CODE_MESSAGES,
              },
              byStatus: USER_WRITE_STATUS_MESSAGES,
              fallback: 'Não foi possível atualizar os dados do usuário.',
            }),
          )
          return false
        }
        // O PATCH valeu: uma falha no cache não desfaz isso nem segura a
        // página (a lista se refaz na próxima visita).
        try {
          // Um GET do detalhe que saiu antes desta resposta pode trazer a
          // conta de ANTES do PATCH: cancelado, ele não reverte o que acabou
          // de ser salvo (a página fica montada quando o perfil mudou).
          await queryClient.cancelQueries({
            queryKey: queryKeys.users.detail(userId),
            exact: true,
          })
          queryClient.setQueryData(queryKeys.users.detail(userId), updated)
          // Rebase da resposta sobre o que foi ENVIADO (`baseAfterWrite`, o
          // mesmo da `GavUserPage`): o campo enviado que a tela ainda mostra
          // passa ao valor do servidor — também quando ele o normaliza (caixa
          // do e-mail) —, e o próximo salvar não o reenvia. A página fica
          // montada quando o perfil mudou.
          applyServerUser(updated, baseAfterWrite(original, form, changes))
          await queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
        } catch {
          // Segue para o aviso de sucesso e a navegação.
        }
        notify.success('Usuário atualizado', 'Os dados do usuário foram atualizados com sucesso.')
        // PP-250: a troca de e-mail pedida agora fica pendente — o aviso diz
        // para onde o link foi e que o e-mail atual segue valendo.
        const pendingNotice = changes.email !== undefined ? pendingEmailNotice(updated) : null
        if (pendingNotice) notify.info(pendingNotice.title, pendingNotice.description)
        if (mounted.current && changes.roleId) {
          notify.warning(
            'Usuário atualizado',
            'As concessões do perfil salvo são aplicadas em uma ação separada: até lá, as permissões do usuário continuam as anteriores.',
          )
          return false
        }
        if (mounted.current) navigate('/users')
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
                    (operatorEstablishmentId(currentUser)
                      ? `Estabelecimento do operador (${operatorEstablishmentId(currentUser)!.slice(0, 8)})`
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
                  onChange={(value) => setForm((prev) => ({ ...prev, partnerId: value ?? '' }))}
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
                onChange={(e) => {
                  const name = e.target.value
                  setForm((prev) => ({ ...prev, name }))
                }}
                className={inputClassName('name')}
                placeholder="Digite o nome"
              />
            </div>

            <div>
              <label htmlFor="user-email" className="mb-2 block text-sm font-bold text-text-base">
                E-mail
              </label>

              <input
                id="user-email"
                type="email"
                disabled={!emailEditable}
                readOnly={!emailEditable}
                aria-readonly={!emailEditable}
                aria-invalid={hasFieldError('email')}
                aria-describedby="user-email-help"
                value={form.email}
                onChange={(e) => {
                  const email = e.target.value
                  setForm((prev) => ({ ...prev, email }))
                  setEmailServerError(null)
                }}
                className={inputClassName('email')}
                placeholder="Digite o e-mail"
              />
              <p id="user-email-help" className="mt-1 text-xs text-text-muted">
                {isEditing
                  ? 'É o e-mail de entrada do usuário. Um e-mail novo só passa a valer depois de confirmado pelo link enviado a ele.'
                  : 'É o e-mail que o usuário vai usar para entrar.'}
              </p>
              {emailServerError && (
                <p role="alert" className="mt-1 text-sm font-semibold text-red-500">
                  {emailServerError}
                </p>
              )}
              {/* PP-248: o estado do e-mail SALVO (o da resposta), não do campo. */}
              {isEditing && userQuery.data && (
                <div className="mt-2">
                  <EmailVerifiedBadge
                    email={userQuery.data.email}
                    emailVerified={userQuery.data.emailVerified}
                  />
                </div>
              )}
            </div>

            {isEditing && userQuery.data?.pendingEmail && (
              <div className="md:col-span-2">
                <PendingEmailNotice
                  pendingEmail={userQuery.data.pendingEmail}
                  hasCurrentEmail={Boolean(userQuery.data.email?.trim())}
                  action={
                    // PP-250: retirar a troca. Só com um e-mail atual: sem ele,
                    // não há o que "continuar valendo".
                    userId && userQuery.data.email?.trim() ? (
                      <CancelPendingEmailChange
                        userId={userId}
                        pendingEmail={userQuery.data.pendingEmail}
                        version={() => baselineVersion.current}
                        onCancelled={applyCancelledPendingEmail}
                      />
                    ) : undefined
                  }
                />
              </div>
            )}
            <div>
              <label htmlFor="user-phone" className="mb-2 block text-sm font-bold text-text-base">
                Telefone
              </label>
              <input
                id="user-phone"
                type="tel"
                placeholder="+55 11 99999-9999"
                value={form.phone}
                onChange={(event) =>
                  setForm((previous) => ({ ...previous, phone: event.target.value }))
                }
                className="h-12 w-full rounded-xl border border-border bg-input px-4"
              />
            </div>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                role="switch"
                aria-label="Alternar acesso ao aplicativo"
                aria-checked={form.appAccessEnabled}
                disabled={isEditing && userQuery.data?.appAccessEnabled === undefined}
                checked={form.appAccessEnabled}
                onChange={(event) =>
                  setForm((previous) => ({ ...previous, appAccessEnabled: event.target.checked }))
                }
              />
              Acesso ao aplicativo
            </label>

            {!isEditing && (
              <div className="md:col-span-2">
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="user-password" className="block text-sm font-bold text-text-base">
                    Senha de Acesso
                  </label>
                  <div className="flex items-center gap-4">
                    {password.value && (
                      <button
                        type="button"
                        onClick={() =>
                          void copySecret(password.value, {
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
                      disabled={generating || saving}
                      className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary hover:text-primary-hover transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Sparkles size={14} />
                      {generating ? 'Gerando...' : 'Gerar senha'}
                    </button>
                  </div>
                </div>

                <div
                  className={`flex items-center h-12 rounded-xl border bg-input px-4 transition-all ${
                    submitAttempted &&
                    createPasswordError(password.value, temporaryPassword, temporaryMinLength)
                      ? 'border-red-300 focus-within:border-red-400'
                      : 'border-border focus-within:border-primary'
                  }`}
                >
                  <PasswordInput
                    id="user-password"
                    autoComplete="new-password"
                    visible={passwordVisible}
                    onVisibleChange={setPasswordVisible}
                    required
                    value={password.value}
                    // Travado enquanto gera (a resposta não passa por cima do
                    // que fosse digitado) e enquanto cria.
                    disabled={generating || saving}
                    onChange={(e) => setPassword({ source: 'typed', value: e.target.value })}
                    className="h-full w-full bg-transparent text-text-base outline-none placeholder:text-text-muted/50"
                    placeholder={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres`}
                  />
                </div>

                <label className="mt-3 flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={temporaryPassword}
                    // Travado como o campo: a geração em voo marca "temporária"
                    // ao chegar, e um clique no meio seria desfeito por ela.
                    disabled={generating || saving}
                    onChange={(e) => setTemporaryPassword(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <span className="text-xs text-text-muted">
                    <span className="font-bold text-text-base">Marcar como senha temporária</span> —
                    o usuário precisará trocá-la no primeiro acesso; vale por{' '}
                    {TEMPORARY_PASSWORD_TTL_LONG} e precisa de pelo menos {temporaryMinLength}{' '}
                    caracteres.
                  </span>
                </label>
                {(temporaryPassword || generated) && (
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
                  disabled={isEditingSelf || saving || granting}
                  onClick={() => setForm((prev) => ({ ...prev, roleId: role.id }))}
                />
              ))}
            </div>
          )}
        </div>

        {isEditingSelf && (
          <p>O próprio perfil e suas concessões não podem ser alterados nesta tela.</p>
        )}
        {isEditing && !isEditingSelf && (
          <div className="rounded-3xl border border-border bg-card p-6">
            <h2 className="font-bold">Aplicar permissões do perfil</h2>
            <p className="text-sm text-text-muted">
              Salve o perfil antes de aplicar suas permissões. A aplicação deixa o usuário
              exatamente com as permissões do perfil salvo: adiciona as que faltam e remove as que
              não fazem parte dele.
            </p>
            <button
              type="button"
              disabled={!canApplyProfile}
              onClick={() => void applyProfile()}
              className="mt-3 rounded-xl bg-primary px-5 py-3 font-bold text-white disabled:opacity-50"
            >
              {granting ? 'Aplicando...' : 'Aplicar concessões do perfil salvo'}
            </button>
          </div>
        )}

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
          <UserPasswordActions
            key={userQuery.data.id}
            user={userQuery.data}
            temporaryPasswordReceivedAt={userQuery.dataUpdatedAt}
          />
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            // Em edição, só com os dados do usuário carregados.
            disabled={
              (isEditing && !userQuery.data) ||
              operatorScopeUnknown ||
              generating ||
              saving ||
              granting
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
