import { useId, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermissionsCatalog } from '../../auth/hooks/use-permissions-catalog'
import type { PermissionFlag } from '../../auth/permissions/permissions.catalog'
import { PERMISSION_PRESENTATION } from '../../profiles/permission-presentation'
import { usePermissionChannel } from '../../profiles/permission-channel'
import { PermissionChannelBadge } from '../../profiles/components/PermissionChannelBadge'
import { grantUserPermissions } from '../api/user-access-api'
import { additionalGrantErrorMessages } from '../grant-errors'
import { isReservedForSuperadmin, missingPrerequisites } from '../grant-rules'
import { userGrantsKey } from '../user-grants'
import { useRequiresOf } from '../use-requires-of'
import { USER_ACCESS_STATUS_MESSAGES } from '../user-errors'

interface AddAdditionalPermissionFormProps {
  userId: string
  /** As permissões do perfil atual: o que ele já dá não se adiciona. */
  profileFlags: readonly PermissionFlag[]
  /**
   * As adicionais ativas da conta, com a validade. Uma delas só conta como já
   * tida se cobrir o prazo escolhido para a concessão nova (a API recusa um
   * pré-requisito que vence antes da dependente: `coversUntil`).
   */
  activeGrants: readonly { permission: PermissionFlag; expiresAt: string | null }[]
  isPagana: boolean
}

const RESERVED_REASON = 'Só a Pagana pode conceder.'

function labelOf(flag: PermissionFlag): string {
  return PERMISSION_PRESENTATION[flag]?.label ?? flag
}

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
}: AddAdditionalPermissionFormProps) {
  const queryClient = useQueryClient()
  const catalog = usePermissionsCatalog(true)
  const channelOf = usePermissionChannel()
  const idPrefix = useId()
  const [selected, setSelected] = useState<PermissionFlag[]>([])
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
    return new Set<PermissionFlag>([
      ...profileFlags,
      ...activeGrants.filter((grant) => covers(grant.expiresAt)).map((grant) => grant.permission),
    ])
  }, [profileFlags, activeGrants, chosenIso])
  const requiresOf = useRequiresOf()

  const options = (catalog.data ?? []).filter((item) => !held.has(item.name))
  const blocked = (flag: PermissionFlag) =>
    !isPagana &&
    (isReservedForSuperadmin(flag) ||
      requiresOf(flag).some((required) => !held.has(required) && isReservedForSuperadmin(required)))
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
          byCode: { ...COMMON_API_ERROR_MESSAGES, ...additionalGrantErrorMessages(error) },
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

  const toggle = (flag: PermissionFlag) =>
    setSelected((current) =>
      current.includes(flag) ? current.filter((item) => item !== flag) : [...current, flag],
    )

  return (
    <div className="mt-4 rounded-2xl border border-border bg-input/25 p-5">
      <h3 className="text-sm font-black text-text-base">Adicionar permissão</h3>
      <p className="mt-1 text-xs font-medium text-text-muted">
        Só aparece o que o perfil atual do usuário não dá. Use quando o acesso precisa ir além do
        perfil.
      </p>
      <fieldset className="mt-3 grid gap-2 sm:grid-cols-2" disabled={grant.isPending}>
        <legend className="sr-only">Permissões a adicionar</legend>
        {options.length === 0 && catalog.isSuccess && (
          <p className="text-xs font-medium text-text-muted sm:col-span-2">
            O perfil e as permissões adicionais já cobrem tudo o que existe.
          </p>
        )}
        {options.map(({ name }) => {
          const requiredBy = suggested.get(name)
          const reserved = blocked(name)
          const channel = channelOf(name)
          const nameId = `${idPrefix}-${name}`
          return (
            <label key={name} className="flex items-start gap-2 text-xs font-bold text-text-muted">
              <input
                type="checkbox"
                className="mt-0.5"
                // O nome acessível é só o da permissão: o chip de canal e as
                // notas ficam dentro do label (clicáveis), mas fora do nome.
                aria-labelledby={nameId}
                checked={chosen.includes(name) || requiredBy !== undefined}
                disabled={requiredBy !== undefined || reserved}
                onChange={() => toggle(name)}
              />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span id={nameId} className="break-words">
                    {labelOf(name)}
                  </span>
                  {channel && <PermissionChannelBadge channel={channel} />}
                </span>
                {requiredBy !== undefined && (
                  <span className="block text-[11px] font-semibold text-text-muted">
                    {`Exigida por ${labelOf(requiredBy)}.`}
                  </span>
                )}
                {reserved && (
                  <span className="block text-[11px] font-semibold text-text-muted">
                    {RESERVED_REASON}
                  </span>
                )}
              </span>
            </label>
          )
        })}
      </fieldset>
      {/* Concessão direta com prazo é do superadmin Pagana (a API recusa os
          demais com 403 SUPERADMIN_REQUIRED): os outros usam o pedido. */}
      {!isPagana ? (
        <p className="mt-3 text-[11px] font-medium text-text-muted">
          Sem prazo. Para uma permissão temporária, use “Solicitar permissão temporária”.
        </p>
      ) : (
        <label className="mt-3 block text-xs font-bold text-text-muted sm:max-w-xs">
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
            className="mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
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
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Plus size={16} /> Adicionar permissões
        </button>
      </div>
    </div>
  )
}
