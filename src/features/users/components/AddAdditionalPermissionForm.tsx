import { useId, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Plus } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermissionsCatalog } from '../../auth/hooks/use-permissions-catalog'
import {
  missingPrerequisites,
  needsUnavailablePrerequisite,
  UNAVAILABLE_PREREQUISITE_REASON,
  type PermissionName,
} from '../../auth/permissions/permission-catalog'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import { PermissionChannelBadge } from '../../profiles/components/PermissionChannelBadge'
import { PermissionGroups } from '../../profiles/components/PermissionGroups'
import { grantUserPermissions } from '../api/user-access-api'
import { additionalGrantErrorMessages } from '../grant-errors'
import { isPasswordFlagBeyondCaller, isReservedForSuperadmin } from '../grant-rules'
import { usePermission } from '../../auth/hooks/use-permission'
import { userGrantsKey } from '../user-grants'
import { useRequiresOf } from '../use-requires-of'
import { USER_ACCESS_STATUS_MESSAGES } from '../user-errors'

interface AddAdditionalPermissionFormProps {
  userId: string
  /** As permissões do perfil atual: o que ele já dá não se adiciona. */
  profileFlags: readonly PermissionName[]
  /**
   * As adicionais ativas da conta, com a validade. Uma delas só conta como já
   * tida se cobrir o prazo escolhido para a concessão nova (a API recusa um
   * pré-requisito que vence antes da dependente: `coversUntil`).
   */
  activeGrants: readonly { permission: PermissionName; expiresAt: string | null }[]
  isPagana: boolean
  /** Define se o bloco começa expandido (padrão: true). */
  defaultOpen?: boolean
}

const RESERVED_REASON = 'Só a Pagana pode conceder.'
const PASSWORD_REASON = 'Só quem tem esta permissão pode concedê-la.'

function toIso(value: string): string | undefined {
  if (!value.trim()) return undefined
  const date = new Date(value)
  return isNaN(date.getTime()) ? undefined : date.toISOString()
}

/**
 * PP-370 — adiciona permissões que o perfil NÃO dá, sobre o perfil atual da
 * conta. O formulário só evita o erro óbvio (o que o perfil já cobre, o que é
 * reservado à Pagana, o pré-requisito que falta); a recusa final é da API, que
 * lê o perfil sob a trava da conta.
 */
export function AddAdditionalPermissionForm({
  userId,
  profileFlags,
  activeGrants,
  isPagana,
  defaultOpen = true,
}: AddAdditionalPermissionFormProps) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(defaultOpen)
  const catalog = usePermissionsCatalog(true)
  const presentation = usePermissionPresentation()
  const { labelOf, namedLabelOf, channelOf } = presentation
  const idPrefix = useId()
  const [selected, setSelected] = useState<PermissionName[]>([])
  const [expiresAt, setExpiresAt] = useState('')
  // "Futuro" é decidido no evento: `Date.now()` não pode rodar no render.
  const [expiryValid, setExpiryValid] = useState(true)

  // Prazo escolhido: `null` = sem prazo (o mais longo de todos). Sem data
  // válida, vale como sem prazo; o botão já trava um prazo no passado.
  const chosenIso = toIso(expiresAt) ?? null
  const held = useMemo(() => {
    const chosen = chosenIso === null ? null : new Date(chosenIso).getTime()
    const covers = (grantExpiresAt: string | null) => {
      if (grantExpiresAt === null) return true // sem prazo cobre qualquer escolha
      if (chosen === null) return false
      const until = new Date(grantExpiresAt).getTime()
      return !isNaN(until) && until >= chosen
    }
    return new Set<PermissionName>([
      ...profileFlags,
      ...activeGrants.filter((grant) => covers(grant.expiresAt)).map((grant) => grant.permission),
    ])
  }, [profileFlags, activeGrants, chosenIso])
  const requiresOf = useRequiresOf()

  // Só o vocabulário concedível hoje (as legadas, até o PP-474: a API recusa
  // uma chave v2 com 400) e nada escondido por `scope` (PP-473 AC4).
  const options = presentation.grantable.filter((name) => !held.has(name))
  const groups = presentation.group(options)
  const { grantableSet } = presentation
  const needsUnavailable = (flag: PermissionName) =>
    needsUnavailablePrerequisite(flag, held, requiresOf, grantableSet)
  // PP-465: fora do superadmin, a flag de senha só vai se o chamador a tem —
  // ela mesma ou no fecho que vai junto.
  const { permissions: callerPermissions } = usePermission()
  const passwordBeyond = (flag: PermissionName) =>
    !isPagana &&
    [flag, ...missingPrerequisites([flag], held, requiresOf).keys()].some((name) =>
      isPasswordFlagBeyondCaller(name, callerPermissions),
    )
  const reservedFor = (flag: PermissionName) =>
    !isPagana &&
    (isReservedForSuperadmin(flag) ||
      // O fecho inteiro: um pré-requisito reservado dois níveis acima também trava.
      [...missingPrerequisites([flag], held, requiresOf).keys()].some(isReservedForSuperadmin))
  const blocked = (flag: PermissionName) =>
    reservedFor(flag) || needsUnavailable(flag) || passwordBeyond(flag)
  // Só o que ainda é oferecido e permitido: uma marcada que virou "já tida"
  // (prazo novo, perfil relido) some da tela, e uma que passou a depender de
  // um pré-requisito reservado (o prazo novo passou do da concessão que o
  // cobria) fica travada — nenhuma das duas pode ir escondida no envio.
  const chosen = selected.filter((flag) => !held.has(flag) && !blocked(flag))
  const suggested = missingPrerequisites(chosen, held, requiresOf)
  const effective = [...chosen, ...suggested.keys()]

  const grant = useMutation({
    mutationFn: () => {
      const iso = toIso(expiresAt)
      return grantUserPermissions(userId, {
        permissions: effective,
        ...(iso && { expiresAt: iso }),
      })
    },
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      setSelected([])
      setExpiresAt('')
      setExpiryValid(true)
      notify.success('Permissões adicionadas', 'A concessão foi registrada para o usuário.')
      await queryClient.invalidateQueries({ queryKey: userGrantsKey(userId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
    },
    onError: async (error) => {
      notify.error(
        'Não foi possível adicionar a permissão',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            ...additionalGrantErrorMessages(error, namedLabelOf),
          },
          byStatus: USER_ACCESS_STATUS_MESSAGES,
          fallback: 'Revise as permissões e tente novamente.',
        }),
      )
      // O perfil ou as concessões podem ter mudado entre a leitura e a
      // concessão (outra aba, um vencimento): relê a conta, as vigentes e a
      // lista de perfis, de onde vem o que o formulário considera "já tido".
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
      await queryClient.invalidateQueries({ queryKey: userGrantsKey(userId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.profiles.list() })
    },
  })

  const toggle = (flag: PermissionName) =>
    setSelected((current) =>
      current.includes(flag) ? current.filter((item) => item !== flag) : [...current, flag],
    )

  return (
    <div
      className={`mt-4 overflow-hidden rounded-2xl border bg-surface transition-colors ${
        open ? 'border-primary/35' : 'border-border hover:border-primary/30'
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`group flex w-full cursor-pointer flex-col gap-3 px-4 py-3.5 text-left transition-colors md:flex-row md:items-center md:justify-between ${
          open ? 'bg-primary/[0.05] hover:bg-primary/[0.08]' : 'bg-surface hover:bg-primary/[0.04]'
        }`}
      >
        <div className="flex min-w-0 items-start gap-2.5 md:items-center">
          <span
            className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors md:mt-0 ${
              open
                ? 'bg-primary text-white'
                : 'bg-primary/10 text-primary group-hover:bg-primary/15 dark:bg-primary/25 dark:text-purple-200'
            }`}
          >
            <Plus size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-text-base">Adicionar permissão</h3>
              {catalog.isSuccess && (
                <span className="whitespace-nowrap rounded-full border border-border/70 bg-card px-2 py-0.5 text-[11px] font-semibold text-text-muted">
                  {options.length} {options.length === 1 ? 'disponível' : 'disponíveis'}
                </span>
              )}
              {chosen.length > 0 && (
                <span className="whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary dark:border dark:border-purple-400/30 dark:bg-primary/25 dark:text-purple-100">
                  {chosen.length} {chosen.length === 1 ? 'selecionada' : 'selecionadas'}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-text-muted">
              Só aparece o que o perfil atual do usuário não dá. Use quando o acesso precisa ir além
              do perfil.
            </p>
          </div>
        </div>
        <span
          className={`inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors md:w-auto md:py-1.5 ${
            open
              ? 'border-primary/35 bg-surface text-primary dark:border-purple-400/45 dark:bg-primary/25 dark:text-purple-100'
              : 'border-primary/30 bg-primary/10 text-primary group-hover:bg-primary group-hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:group-hover:border-primary dark:group-hover:bg-primary dark:group-hover:text-white'
          }`}
        >
          {open ? 'Ocultar' : 'Adicionar'}
          <ChevronDown
            size={14}
            className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-border p-4 sm:p-5">
          <fieldset disabled={grant.isPending}>
            <legend className="sr-only">Permissões a adicionar</legend>
            {options.length === 0 && catalog.isSuccess && (
              <p className="text-xs font-medium text-text-muted">
                O perfil e as permissões adicionais já cobrem tudo o que existe.
              </p>
            )}
            <PermissionGroups groups={groups} className="space-y-3">
              {(group) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.names.map((name) => {
                    const requiredBy = suggested.get(name)
                    const reserved = reservedFor(name)
                    const unavailable = !reserved && needsUnavailable(name)
                    const notHeld = !reserved && !unavailable && passwordBeyond(name)
                    const channel = channelOf(name)
                    const includes = presentation.includesOf(name)
                    const nameId = `${idPrefix}-${name}`
                    return (
                      <label
                        key={name}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-card/40 p-2.5 text-xs font-medium text-text-base transition-colors hover:border-primary/40"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          // O nome acessível é só o da permissão: o chip de canal e as
                          // notas ficam dentro do label (clicáveis), mas fora do nome.
                          aria-labelledby={nameId}
                          checked={chosen.includes(name) || requiredBy !== undefined}
                          disabled={requiredBy !== undefined || reserved || unavailable || notHeld}
                          onChange={() => toggle(name)}
                        />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span id={nameId} className="break-words font-semibold text-text-base">
                              {labelOf(name)}
                            </span>
                            {channel && <PermissionChannelBadge channel={channel} />}
                          </span>
                          {includes && (
                            <span className="mt-0.5 block text-[11px] font-normal text-text-muted">
                              {includes}
                            </span>
                          )}
                          {requiredBy !== undefined && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-text-muted">
                              {`Exigida por ${labelOf(requiredBy)}.`}
                            </span>
                          )}
                          {reserved && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-text-muted">
                              {RESERVED_REASON}
                            </span>
                          )}
                          {unavailable && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-text-muted">
                              {UNAVAILABLE_PREREQUISITE_REASON}
                            </span>
                          )}
                          {notHeld && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-text-muted">
                              {PASSWORD_REASON}
                            </span>
                          )}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            </PermissionGroups>
          </fieldset>
          {/* Concessão direta com prazo é do superadmin Pagana (a API recusa os
              demais com 403 SUPERADMIN_REQUIRED): os outros usam o pedido. */}
          {!isPagana ? (
            <p className="mt-3 text-[11px] font-medium text-text-muted">
              Sem prazo. Para uma permissão temporária, use “Solicitar permissão temporária”.
            </p>
          ) : (
            <label className="mt-4 block text-xs font-semibold text-text-muted sm:max-w-xs">
              Válida até (opcional)
              <input
                type="datetime-local"
                aria-label="Válida até"
                value={expiresAt}
                aria-invalid={!expiryValid}
                onChange={(event) => {
                  const value = event.target.value
                  setExpiresAt(value)
                  setExpiryValid(value === '' || new Date(value).getTime() > Date.now())
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault()
                }}
                className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
              />
              {!expiryValid && (
                <span className="mt-1 block text-[11px] font-semibold text-red-600">
                  Escolha uma data futura.
                </span>
              )}
              {expiresAt === '' && (
                <span className="mt-1 block text-[11px] font-medium text-text-muted">
                  Sem data, a permissão fica sem prazo.
                </span>
              )}
            </label>
          )}
          <div className="mt-4">
            <button
              type="button"
              disabled={chosen.length === 0 || !expiryValid || grant.isPending}
              onClick={() => {
                // A data válida na escolha pode ter virado passado até o clique.
                if (expiresAt !== '' && !(new Date(expiresAt).getTime() > Date.now())) {
                  setExpiryValid(false)
                  return
                }
                grant.mutate()
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus size={16} /> Adicionar permissões
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
