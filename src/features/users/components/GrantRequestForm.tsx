import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Send } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import {
  missingPrerequisites,
  needsUnavailablePrerequisite,
  UNAVAILABLE_PREREQUISITE_REASON,
  type PermissionName,
} from '../../auth/permissions/permission-catalog'
import { usePermissionPresentation } from '../../auth/hooks/use-permission-presentation'
import { queryKeys } from '../../../lib/query/query-keys'
import { PermissionGroups } from '../../profiles/components/PermissionGroups'
import { createGrantRequest } from '../api/grant-requests-api'
import { useRequiresOf } from '../use-requires-of'
import { additionalGrantErrorMessages } from '../grant-errors'

const MAX_JUSTIFICATION = 500

interface GrantRequestFormProps {
  userId: string
  /** As permissões concedíveis que o catálogo da API oferece para a central. */
  flags: readonly PermissionName[]
  /**
   * O perfil atual do usuário: o que ele já dá não se pede. A API também
   * recusa criar (409 `PERMISSION_COVERED_BY_PROFILE`), e aí a conta é relida.
   */
  profileFlags?: readonly PermissionName[]
  /** Define se o bloco começa expandido (padrão: true). */
  defaultOpen?: boolean
}

/**
 * Pedido de permissão TEMPORÁRIA para uma conta da central: nada é concedido
 * aqui, outro administrador (com `canApproveGrantRequests`) decide depois em
 * "Solicitações". A validade é obrigatória e precisa estar no futuro.
 */
export function GrantRequestForm({
  userId,
  flags: allFlags,
  profileFlags = [],
  defaultOpen = true,
}: GrantRequestFormProps) {
  const flags = allFlags.filter((flag) => !profileFlags.includes(flag))
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(defaultOpen)
  const { labelOf, namedLabelOf, includesOf, group, grantableSet } = usePermissionPresentation()
  const [selected, setSelected] = useState<PermissionName[]>([])
  const [expiresAt, setExpiresAt] = useState('')
  const [justification, setJustification] = useState('')

  // "Futuro" é decidido no evento (`Date.now()` não pode rodar no render): ao
  // digitar a validade e de novo no clique, que é quando o relógio importa.
  const [expiryValid, setExpiryValid] = useState(false)
  const isFuture = (value: string) => {
    const time = new Date(value).getTime()
    return value !== '' && !Number.isNaN(time) && time > Date.now()
  }
  const expiresDate = expiresAt ? new Date(expiresAt) : null
  // Só o que ainda é oferecido: uma marcada que o perfil passou a dar (lista de
  // perfis carregada, conta relida) some da tela e não pode ir escondida no envio.
  // Os pré-requisitos que o perfil não dá vão junto no pedido (como em
  // "Adicionar permissão"): sem eles, a aprovação seria recusada com 409
  // PERMISSION_PREREQUISITE_MISSING. Um que a conta já tenha como adicional só
  // estende a validade dele na aprovação.
  const requiresOf = useRequiresOf()
  // O fecho traria um nome que não se concede hoje (v2 antes do PP-474, ou
  // fora do catálogo): a aprovação seria recusada inteira.
  const needsUnavailable = (flag: PermissionName) =>
    needsUnavailablePrerequisite(flag, new Set(profileFlags), requiresOf, grantableSet)
  const chosen = selected.filter((flag) => flags.includes(flag) && !needsUnavailable(flag))
  const suggested = missingPrerequisites(chosen, new Set(profileFlags), requiresOf)
  const requested = [...chosen, ...suggested.keys()]
  const canSubmit = chosen.length > 0 && expiryValid && justification.trim().length > 0

  const request = useMutation({
    mutationFn: () =>
      createGrantRequest(userId, {
        permissions: requested,
        expiresAt: expiresDate!.toISOString(),
        justification: justification.trim(),
      }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.grantRequests.all })
      setSelected([])
      setExpiresAt('')
      setExpiryValid(false)
      setJustification('')
      notify.success('Solicitação enviada', 'Aguarde a decisão de outro administrador.')
    },
    onError: (error) => {
      // O perfil pode ter mudado (ou não estar na lista): relê a conta e a
      // lista de perfis, e a flag coberta some da tela.
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.list() })
      notify.error(
        'Não foi possível enviar a solicitação',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            PERMISSION_COVERED_BY_PROFILE: additionalGrantErrorMessages(error, namedLabelOf)
              .PERMISSION_COVERED_BY_PROFILE,
          },
          byStatus: {
            400: 'Revise as permissões e a validade: ela precisa estar no futuro.',
            403: 'Você não pode solicitar permissões para esta conta.',
          },
          fallback: 'Tente novamente em instantes.',
        }),
      )
    },
  })

  const toggle = (flag: PermissionName) =>
    setSelected((current) =>
      current.includes(flag) ? current.filter((item) => item !== flag) : [...current, flag],
    )

  return (
    <div
      className={`mt-3 overflow-hidden rounded-2xl border bg-surface transition-colors ${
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
            className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors md:mt-0 ${
              open
                ? 'border-primary bg-primary text-white'
                : 'border-border/70 bg-card text-text-muted group-hover:border-primary/30 group-hover:text-primary dark:group-hover:border-purple-400/40 dark:group-hover:text-purple-200'
            }`}
          >
            <Send size={13} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-text-base">
                Solicitar permissão temporária
              </h3>
              {chosen.length > 0 && (
                <span className="whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary dark:border dark:border-purple-400/30 dark:bg-primary/25 dark:text-purple-100">
                  {chosen.length} {chosen.length === 1 ? 'selecionada' : 'selecionadas'}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-text-muted">
              O pedido só vale depois que outro administrador aprovar em Solicitações.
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
          {open ? 'Ocultar' : 'Solicitar'}
          <ChevronDown
            size={14}
            className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-border p-4 sm:p-5">
          <fieldset>
            <legend className="sr-only">Permissões solicitadas</legend>
            <PermissionGroups groups={group(flags)} className="space-y-3">
              {(permissionGroup) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  {permissionGroup.names.map((flag) => {
                    const requiredBy = suggested.get(flag)
                    const includes = includesOf(flag)
                    const unavailable = requiredBy === undefined && needsUnavailable(flag)
                    return (
                      <label
                        key={flag}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-card/40 p-2.5 text-xs font-medium text-text-base transition-colors hover:border-primary/40"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          // `chosen`, não `selected`: uma marcada que ficou travada
                          // (fecho inconcedível) não vai no envio e não aparece marcada.
                          checked={chosen.includes(flag) || requiredBy !== undefined}
                          disabled={requiredBy !== undefined || unavailable}
                          onChange={() => toggle(flag)}
                        />
                        <span className="min-w-0">
                          <span className="font-semibold text-text-base">{labelOf(flag)}</span>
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
                          {unavailable && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-text-muted">
                              {UNAVAILABLE_PREREQUISITE_REASON}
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
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-text-muted">
              Válido até
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => {
                  setExpiresAt(event.target.value)
                  setExpiryValid(isFuture(event.target.value))
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault()
                }}
                aria-label="Validade do pedido"
                aria-invalid={expiresAt !== '' && !expiryValid}
                className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
              />
              {expiresAt !== '' && !expiryValid && (
                <span className="mt-1 block text-[11px] font-semibold text-red-600">
                  Escolha uma data futura.
                </span>
              )}
            </label>
            <label className="block text-xs font-semibold text-text-muted">
              Justificativa
              <input
                type="text"
                value={justification}
                maxLength={MAX_JUSTIFICATION}
                onChange={(event) => setJustification(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault()
                }}
                aria-label="Justificativa do pedido"
                className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-border bg-input px-3 text-sm font-normal text-text-base"
              />
            </label>
          </div>
          <div className="mt-4">
            <button
              type="button"
              disabled={!canSubmit || request.isPending}
              onClick={() => {
                if (!isFuture(expiresAt)) {
                  setExpiryValid(false)
                  return
                }
                request.mutate()
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send size={16} /> Enviar solicitação
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
