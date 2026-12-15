import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArrowLeft, Check, Save, ShieldCheck } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  isGrantable,
  missingPrerequisites,
  type PermissionName,
} from '../features/auth/permissions/permission-catalog'
import { useAuth } from '../features/auth/context/use-auth'
import { usePermissionsCatalog } from '../features/auth/hooks/use-permissions-catalog'
import { usePermissionPresentation } from '../features/auth/hooks/use-permission-presentation'
import { isAccountOnly } from '../features/users/grant-rules'
import {
  archiveProfile,
  createProfile,
  getProfile,
  updateProfile,
} from '../features/profiles/api/profiles-api'
import { PERMISSION_CHANNEL_LABEL } from '../features/profiles/permission-channel'
import { PermissionGroups } from '../features/profiles/components/PermissionGroups'
import { useRequiresOf } from '../features/users/use-requires-of'
import { permissionLabelsOf, type PermissionLabelOf } from '../features/users/grant-errors'
import { removePermissions, selectPermission } from '../features/profiles/profile-selection'
import { ApiError } from '../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { ConfirmProfilePermissionsModal } from '../features/profiles/components/ConfirmProfilePermissionsModal'
import { diffProfilePermissions } from '../features/profiles/profile-diff'
import { notify } from '../components/@core/CustomToast'
import { named } from '../lib/named-list'
import { queryKeys } from '../lib/query/query-keys'

// PP-365: a edição tirou uma permissão de que outra ainda depende (no perfil ou
// na concessão adicional de algum usuário), ou escolheu uma sem o pré-requisito.
const PROFILE_DEPENDENCY_MESSAGES = {
  PERMISSION_REQUIRED_BY_GRANTED:
    'Outra permissão deste perfil, ou a concessão adicional de algum usuário, depende de uma permissão que você tirou. Mantenha a permissão ou revogue a dependente antes.',
  PERMISSION_PREREQUISITE_MISSING:
    'Uma das permissões escolhidas exige outra que não está no perfil. Marque também a permissão exigida.',
}

// A validação de voucher é do parceiro: a API recusa a flag num perfil GAV.
const GAV_FORBIDDEN_FLAG: PermissionName = 'canValidateVouchers'
/**
 * 409 `PERMISSION_REQUIRED_BY_GRANTED` (PP-365): nomeia quem depende da permissão
 * tirada — os usuários com concessão adicional (`users`) e/ou as permissões que
 * seguem no perfil (`permissions`). Nunca mostra código nem id.
 */
function requiredByGrantedMessage(error: unknown, labelOf: PermissionLabelOf): string {
  const base = PROFILE_DEPENDENCY_MESSAGES.PERMISSION_REQUIRED_BY_GRANTED
  if (!(error instanceof ApiError) || error.code !== 'PERMISSION_REQUIRED_BY_GRANTED') return base
  const body = (error.responseBody ?? {}) as { users?: unknown; permissions?: unknown }
  const users = (Array.isArray(body.users) ? body.users : [])
    .map((user) => (user as { name?: unknown } | null)?.name)
    .filter((name): name is string => typeof name === 'string' && name.trim() !== '')
  const flags = permissionLabelsOf(body.permissions, labelOf)
  const parts = [base]
  if (users.length > 0) parts.push(`Usuários com concessão adicional: ${named(users)}.`)
  if (flags.length > 0) parts.push(`Permissões que dependem dela: ${named(flags)}.`)
  return parts.join(' ')
}

const NO_PERMISSIONS: PermissionName[] = []
const NO_DIFF = { added: [] as PermissionName[], removed: [] as PermissionName[] }

function sameFlags(a: readonly PermissionName[], b: readonly PermissionName[]): boolean {
  const set = new Set(b)
  return a.length === b.length && a.every((flag) => set.has(flag))
}

export function ProfileForm() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { id } = useParams()
  const editing = Boolean(id)
  const [name, setName] = useState('')
  const [label, setLabel] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<'gav' | 'partner'>('gav')
  const [permissions, setPermissions] = useState<PermissionName[]>([])
  // Os pré-requisitos que o editor marcou sozinho (PP-473 AC2): saem de novo
  // quando nada marcado os exige mais, para desmarcar desfazer o marcar.
  const [autoAdded, setAutoAdded] = useState<ReadonlySet<PermissionName>>(new Set())
  const [confirming, setConfirming] = useState(false)
  // As permissões como estão GRAVADAS no servidor: o diff do modal e o "mudou?"
  // comparam com isto. O rascunho só é hidratado uma vez (um refetch não apaga
  // a edição), mas a base acompanha cada leitura: depois de uma recusa ou de
  // uma edição de outra pessoa, a confirmação mostra o que o salvar muda DE
  // FATO — uma base velha listaria entradas e saídas erradas e o salvar
  // desfaria, calado, a mudança alheia.
  const hydratedFor = useRef<string | null>(null)
  // O conjunto com que o rascunho foi hidratado: enquanto o operador não mexer
  // nas permissões, o salvar não as manda (um salvar só de rótulo/descrição
  // não pode reescrever o conjunto que outra pessoa mudou no meio tempo).
  const [hydratedPermissions, setHydratedPermissions] = useState<PermissionName[]>([])
  // O mesmo para rótulo e descrição: o salvar só manda o que o operador mudou.
  const [hydratedText, setHydratedText] = useState({ label: '', description: '' })
  const { user } = useAuth()
  const permissionsCatalog = usePermissionsCatalog(true)
  const presentation = usePermissionPresentation()
  const requiresOf = useRequiresOf()
  const profile = useQuery({
    queryKey: queryKeys.profiles.detail(id ?? ''),
    queryFn: () => getProfile(id!),
    enabled: editing,
  })
  /*
   * Hydrate the editable draft only when its remote profile changes (a refetch
   * never wipes the edit); the baseline below follows every read instead.
   */
  useEffect(() => {
    if (profile.data && hydratedFor.current !== profile.data.id) {
      hydratedFor.current = profile.data.id
      setName(profile.data.name)
      setLabel(profile.data.label)
      setDescription(profile.data.description)
      setKind(profile.data.kind)
      setPermissions(profile.data.permissions ?? [])
      setAutoAdded(new Set())
      setHydratedPermissions(profile.data.permissions ?? [])
      setHydratedText({ label: profile.data.label, description: profile.data.description })
    }
  }, [profile.data])
  const save = useMutation({
    mutationFn: () =>
      editing
        ? updateProfile(id!, {
            ...(label !== hydratedText.label && { label }),
            ...(description !== hydratedText.description && { description }),
            ...(permissionsTouched && { permissions }),
          })
        : createProfile({ name, label, description, kind, permissions }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      setConfirming(false)
      // Quem edita o próprio perfil tem a sessão encerrada pela API: o refetch
      // abaixo pode levar 401 e deslogar, então o aviso e a navegação não
      // esperam por ele.
      notify.success('Perfil salvo')
      navigate('/perfis')
      void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.all })
      // As contas do perfil e as concessões delas (`coveredByProfile`) mudaram.
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.all })
    },
    onError: (error) => {
      setConfirming(false)
      // O perfil pode ter mudado no servidor (409 "ou ele mudou"): relê, e a
      // base do diff acompanha (o rascunho fica).
      if (editing) void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.detail(id!) })
      notify.error(
        'Não foi possível salvar o perfil',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_PREREQUISITE_MISSING:
              PROFILE_DEPENDENCY_MESSAGES.PERMISSION_PREREQUISITE_MISSING,
            PERMISSION_REQUIRED_BY_GRANTED: requiredByGrantedMessage(
              error,
              presentation.namedLabelOf,
            ),
          },
          byStatus: {
            409: 'Já existe um perfil com este identificador, ou ele mudou. Revise e tente de novo.',
            400: 'Alguns dados não foram aceitos. Revise nome, tipo e permissões.',
          },
          fallback: 'Tente novamente em instantes.',
        }),
      )
    },
  })
  const archive = useMutation({
    mutationFn: () => archiveProfile(id!),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.profiles.all })
      notify.success('Perfil arquivado')
      navigate('/perfis')
    },
    onError: (error) =>
      notify.error(
        'Não foi possível arquivar',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PROFILE_IN_USE: 'Este perfil está em uso e não pode ser arquivado.',
          },
          fallback: 'Tente novamente em instantes.',
        }),
      ),
  })
  const immutable = Boolean(profile.data?.immutable)
  const remoteDefinitions = presentation.catalog
  // PP-368: editar o conjunto de permissões vale já para os usuários do perfil
  // e encerra as sessões deles — só com a confirmação. Criar não pede.
  const baseline = profile.data?.permissions ?? NO_PERMISSIONS
  const permissionsTouched = !sameFlags(permissions, hydratedPermissions)
  const permissionsDiff = permissionsTouched
    ? diffProfilePermissions(baseline, permissions)
    : NO_DIFF
  const role = user?.role
  const holdsThisProfile =
    editing &&
    Boolean(role) &&
    (typeof role === 'string'
      ? role === profile.data?.name
      : role?.id === id || (role?.name !== undefined && role.name === profile.data?.name))
  const permissionsChanged = permissionsDiff.added.length + permissionsDiff.removed.length > 0
  // PP-473 AC2: os pré-requisitos vêm juntos. Marcar uma permissão marca o
  // que ela exige (o fecho inteiro: a API só declara os diretos), e um
  // pré-requisito de outra marcada fica travado até a dependente sair — o
  // salvar nunca leva um conjunto que a API recusaria com 409.
  const requiredBy = new Map<PermissionName, PermissionName>()
  const selectedSet = new Set(permissions)
  for (const flag of permissions) {
    for (const required of requiresOf(flag)) {
      if (selectedSet.has(required) && !requiredBy.has(required)) requiredBy.set(required, flag)
    }
  }
  // O tipo de perfil recusa a permissão (a API devolve 400/409 no salvar).
  // A regra de `scope` vale só para as legadas: uma v2 ou um nome desconhecido
  // não tem `scope` (ADR-0034 D1) e não é, por isso, da GAV.
  // Fora do catálogo a API também não conhece o nome: em nenhum tipo de
  // perfil ele volta a entrar (se gravado, pode sair).
  const outOfCatalog = (flag: PermissionName) =>
    remoteDefinitions.size > 0 && !remoteDefinitions.has(flag)
  const forbiddenUnder = (profileKind: 'gav' | 'partner', flag: PermissionName) => {
    if (outOfCatalog(flag)) return true
    if (profileKind === 'gav') return flag === GAV_FORBIDDEN_FLAG
    const definition = remoteDefinitions.get(flag)
    // Legada (concedível) só entra em perfil de parceiro com `scope: 'partner'`.
    return definition !== undefined && isGrantable(definition) && definition.scope !== 'partner'
  }
  const forbiddenFor = (flag: PermissionName) => forbiddenUnder(kind, flag)
  // Um evento de clique já chega com o estado do render anterior aplicado
  // (React descarrega eventos discretos em sincronia), e o próximo estado sai
  // de funções puras (`profile-selection.ts`): nada muda dentro de um updater.
  const applyRemoval = (names: readonly PermissionName[], nextKind = kind) => {
    const { selection, cascaded } = removePermissions({ permissions, autoAdded }, names, requiresOf)
    setPermissions(selection.permissions)
    setAutoAdded(selection.autoAdded)
    if (cascaded.length > 0) {
      notify.warning(
        'Permissões retiradas junto',
        `Dependiam de uma permissão que ${nextKind === kind ? 'você desmarcou' : 'este tipo de perfil não aceita'}: ${named(cascaded.map(presentation.labelOf))}.`,
      )
    }
  }
  const toggle = (flag: PermissionName) => {
    if (permissions.includes(flag)) {
      applyRemoval([flag])
      return
    }
    const selection = selectPermission({ permissions, autoAdded }, flag, requiresOf)
    setPermissions(selection.permissions)
    setAutoAdded(selection.autoAdded)
  }
  // As concedíveis do catálogo (as legadas até o PP-474) e, no fim, qualquer
  // permissão gravada no perfil que não está entre elas — fora do catálogo ou
  // uma chave v2 —: ela aparece e pode ser desmarcada, nunca some calada
  // (PP-473 AC3).
  // Inclui as gravadas: desmarcada por engano, a permissão continua na grade
  // para voltar a ser marcada.
  const grantableNames = presentation.grantable
  const { grantableSet } = presentation
  // Permissão só de conta (PP-759) não entra em perfil: a API recusa. Se já
  // vier marcada, aparece (desmarcável) para o perfil voltar a salvar.
  const gridNames = [
    ...grantableNames.filter((flag) => !isAccountOnly(flag) || permissions.includes(flag)),
    ...[...new Set([...hydratedPermissions, ...permissions])].filter(
      (flag) => !grantableSet.has(flag),
    ),
  ]
  return (
    <main className="mx-auto min-w-0 w-full max-w-7xl overflow-x-hidden">
      <div className="mb-6">
        <Link
          to="/perfis"
          className="inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted transition-colors hover:text-primary"
        >
          <ArrowLeft size={16} /> Voltar para perfis
        </Link>
      </div>
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tighter text-text-base md:text-4xl">
          {editing ? 'Editar perfil' : 'Novo perfil'}
        </h1>
        <p className="mt-1 text-sm font-medium text-text-muted md:text-base">
          {editing
            ? 'Atualize a identificação e as permissões deste perfil de acesso.'
            : 'Crie um template de permissões para atribuir aos usuários.'}
        </p>
        {immutable && (
          <p className="mt-3 inline-flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-bold text-amber-700">
            <ShieldCheck size={16} />
            Perfil fixo — definido pelo contrato.
          </p>
        )}
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (save.isPending) return
          if (editing && permissionsChanged) setConfirming(true)
          else save.mutate()
        }}
        className="space-y-6"
      >
        <section className="grid gap-5 rounded-3xl border border-border bg-card p-8 shadow-sm md:grid-cols-2">
          <h2 className="col-span-full text-lg font-semibold uppercase tracking-tighter text-text-base">
            Dados do perfil
          </h2>
          <label className="text-sm font-bold text-text-base">
            <span className="mb-2 block">Nome</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value.toUpperCase())}
              className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary"
              placeholder="EX.: OPERADOR_REGIONAL"
              disabled={editing || immutable}
            />
          </label>
          <label className="text-sm font-bold text-text-base">
            <span className="mb-2 block">Rótulo</span>
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary"
              placeholder="Ex.: Operador regional"
              disabled={immutable}
            />
          </label>
          <label className="text-sm font-bold text-text-base md:col-span-2">
            <span className="mb-2 block">Descrição</span>
            <textarea
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-border bg-input px-4 py-3 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary"
              rows={3}
              placeholder="Descreva os acessos que este perfil reúne."
              disabled={immutable}
            />
          </label>
          <label className="text-sm font-bold text-text-base">
            <span className="mb-2 block">Tipo</span>
            <select
              value={kind}
              onChange={(e) => {
                const next = e.target.value as 'gav' | 'partner'
                setKind(next)
                // A mesma regra da grade (`forbiddenUnder`): de um perfil de
                // parceiro sai a legada que não é de escopo parceiro, e a API recusa
                // `canValidateVouchers` num perfil GAV (400). As dependentes
                // saem junto, com aviso; os automáticos órfãos também.
                applyRemoval(
                  permissions.filter((flag) => forbiddenUnder(next, flag)),
                  next,
                )
              }}
              disabled={editing || immutable}
              className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none transition-all focus:border-primary"
            >
              <option value="gav">Central GAV</option>
              <option value="partner">Parceiro</option>
            </select>
          </label>
        </section>
        <section className="rounded-3xl border border-border bg-card p-6 shadow-sm md:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">
                Permissões
              </h2>
              <p className="mt-1 text-sm font-medium text-text-muted">
                Selecione os acessos que serão concedidos com este perfil.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
              {permissions.length} selecionada{permissions.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* O escopo de cada flag vem do catálogo da API: sem ele, toda flag
              pareceria da GAV e um perfil de parceiro ficaria impossível de
              montar. A grade espera o catálogo (ou oferece tentar de novo). */}
          {!permissionsCatalog.isSuccess ? (
            permissionsCatalog.isError ? (
              <p className="text-sm font-medium text-text-muted">
                Não foi possível carregar as permissões.{' '}
                <button
                  type="button"
                  className="font-bold text-primary underline"
                  onClick={() => void permissionsCatalog.refetch()}
                >
                  Tentar de novo
                </button>
              </p>
            ) : (
              <p className="text-sm font-medium text-text-muted">Carregando permissões…</p>
            )
          ) : (
            <PermissionGroups groups={presentation.group(gridNames)} className="space-y-6">
              {(group) => (
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                  {group.names.map((flag) => {
                    const definition = remoteDefinitions.get(flag)
                    const selected = permissions.includes(flag)
                    const partnerOnly = kind === 'gav' && flag === GAV_FORBIDDEN_FLAG
                    // Marcada num perfil já existente (GAV com a flag de parceiro, ou
                    // parceiro legado com uma flag da GAV): deixa desmarcar, senão o
                    // perfil nunca mais salvaria — a API recusa o conjunto com ela.
                    // A mesma regra do seletor de Tipo (`forbiddenUnder`).
                    const unknownName = outOfCatalog(flag)
                    const gavOnPartner = kind === 'partner' && !unknownName && forbiddenFor(flag)
                    // Pré-requisito de outra marcada: travado até ela sair — mas
                    // nunca uma que o tipo de perfil recusa (essa sempre sai).
                    const dependent = requiredBy.get(flag)
                    const locked = selected && dependent !== undefined && !forbiddenFor(flag)
                    // Marcá-la traria junto um pré-requisito que o tipo recusa
                    // ou que ainda não se concede (uma v2 gravada, antes do
                    // PP-474: a API recusaria o conjunto com 400).
                    const needsForbidden =
                      !selected &&
                      [
                        ...missingPrerequisites([flag], new Set(permissions), requiresOf).keys(),
                      ].some(
                        (required) =>
                          forbiddenFor(required) ||
                          (!grantableSet.has(required) && !hydratedPermissions.includes(required)),
                      )
                    const disabled =
                      immutable ||
                      ((gavOnPartner || partnerOnly || needsForbidden || unknownName) &&
                        !selected) ||
                      locked
                    const channel = presentation.channelOf(flag)
                    const includes = presentation.includesOf(flag)

                    return (
                      <label
                        key={flag}
                        className={`group relative flex min-w-0 items-start gap-4 rounded-2xl border p-4 transition-all ${
                          selected
                            ? 'border-primary bg-primary/5 shadow-sm shadow-primary/10'
                            : 'border-border bg-input/25 hover:border-primary/40 hover:bg-primary/[0.02]'
                        } ${
                          disabled
                            ? 'cursor-not-allowed opacity-45'
                            : 'cursor-pointer active:scale-[0.99]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={disabled}
                          onChange={() => toggle(flag)}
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
                            className={`transition-transform ${selected ? 'scale-100' : 'scale-0'}`}
                          />
                        </span>

                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <strong className="break-words text-sm text-text-base">
                              {presentation.labelOf(flag)}
                            </strong>
                            {channel && (
                              <small className="shrink-0 rounded bg-page px-1.5 py-0.5 text-[10px] font-bold text-text-muted">
                                {PERMISSION_CHANNEL_LABEL[channel]}
                              </small>
                            )}
                          </span>
                          {partnerOnly && (
                            <small className="font-semibold text-amber-700">
                              Exclusiva de perfis de parceiro.
                            </small>
                          )}
                          {gavOnPartner && !selected && (
                            <small className="font-semibold text-amber-700">
                              Exclusiva de perfis da central GAV.
                            </small>
                          )}
                          {unknownName && !selected && (
                            <small className="font-semibold text-amber-700">
                              Não existe mais no catálogo de permissões.
                            </small>
                          )}
                          {needsForbidden && !gavOnPartner && !partnerOnly && !unknownName && (
                            <small className="font-semibold text-amber-700">
                              Exige uma permissão que este perfil não aceita.
                            </small>
                          )}
                          {locked && (
                            <small className="font-semibold text-text-muted">
                              {`Exigida por ${presentation.labelOf(dependent)}.`}
                            </small>
                          )}
                          {definition?.exposesMonetaryTotals && (
                            <small className="font-semibold text-amber-700">Mostra totais</small>
                          )}
                          {includes && (
                            <small className="break-words text-text-muted">{includes}</small>
                          )}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            </PermissionGroups>
          )}
        </section>
        {!immutable && (
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              disabled={save.isPending}
              className="inline-flex cursor-pointer items-center justify-center gap-3 rounded-2xl bg-primary px-8 py-4 text-sm font-bold text-white shadow-xl shadow-primary/20 transition-all hover:bg-primary-hover active:scale-95 disabled:cursor-wait disabled:opacity-60"
            >
              <Save size={18} /> {save.isPending ? 'Salvando...' : 'Salvar perfil'}
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => window.confirm('Arquivar este perfil?') && archive.mutate()}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-red-200 px-5 py-3 text-sm font-bold text-red-600 transition-colors hover:bg-red-50"
              >
                <Archive size={18} /> Arquivar
              </button>
            )}
          </div>
        )}
      </form>
      {confirming && (
        <ConfirmProfilePermissionsModal
          added={permissionsDiff.added}
          removed={permissionsDiff.removed}
          userCount={profile.data?.userCount}
          includesCurrentUser={holdsThisProfile}
          pending={save.isPending}
          onConfirm={() => save.mutate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </main>
  )
}
