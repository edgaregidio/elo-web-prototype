import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import { getPreferences, putPreferences } from '../api/notifications-api'
import { usePartnerArea } from '../../auth/permissions/use-partner-area'
import { changedPreferences, preferenceKey } from '../preferences-diff'
import {
  NOTIFICATION_TYPES,
  PARTNER_NOTIFICATION_TYPES,
  notificationTypeLabel,
  type NotificationChannel,
  type NotificationPreference,
  type NotificationPreferenceInput,
  type NotificationType,
} from '../types/notification.types'

const CHANNELS: { channel: NotificationChannel; header: string; suffix: string }[] = [
  { channel: 'IN_APP', header: 'No sistema', suffix: 'no sistema' },
  { channel: 'EMAIL', header: 'E-mail', suffix: 'por e-mail' },
  { channel: 'PUSH', header: 'Push (aplicativo)', suffix: 'por push' },
]

/** Os tipos na ordem do catálogo; um tipo que o web não conhece vai ao fim. */
function orderedTypes(items: NotificationPreference[]): string[] {
  const seen = new Set(items.map((item) => item.type))
  const known = NOTIFICATION_TYPES.filter((type) => seen.has(type)) as string[]
  const unknown = [...seen].filter((type) => !NOTIFICATION_TYPES.includes(type as NotificationType))
  return [...known, ...unknown.sort()]
}

/**
 * A matriz tipo × canal (`GET/PUT /notifications/preferences`). "No sistema"
 * é bloqueado quando `locked` (tipos de ação); push é só leitura na web —
 * configura-se no aplicativo; e-mail é livre. "Salvar" manda só o que mudou.
 */
export function NotificationPreferences() {
  const queryClient = useQueryClient()
  // Conta de estabelecimento (PP-626): a matriz mostra só os seis tipos que
  // chegam a ela; os da GAV (e qualquer tipo que o web ainda não conhece) ficam
  // de fora. "Salvar" só manda o que mudou, então o que não aparece não vai.
  const partner = usePartnerArea()
  const query = useQuery({
    queryKey: queryKeys.notifications.preferences(),
    queryFn: getPreferences,
  })
  const [draft, setDraft] = useState<Record<string, boolean>>({})

  const saved = useMemo(() => query.data?.items ?? [], [query.data])
  const byKey = useMemo(
    () => new Map(saved.map((item) => [preferenceKey(item.type, item.channel), item])),
    [saved],
  )
  const changes = useMemo(() => changedPreferences(saved, draft), [saved, draft])

  // O toast é o default global do `MutationCache`. No erro a matriz é relida
  // (um 400 pode ser um tipo ou canal que o catálogo já não tem) e o rascunho
  // fica na tela: o que sumiu da matriz deixa de contar como mudança.
  const save = useMutation({
    mutationFn: (items: NotificationPreferenceInput[]) => putPreferences(items),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.preferences() })
    },
    onSuccess: (result) => {
      queryClient.setQueryData(queryKeys.notifications.preferences(), result)
      setDraft({})
      notify.success('Preferências salvas')
    },
  })

  if (query.isPending) {
    return (
      <p role="status" className="p-10 text-center text-sm font-bold text-text-muted">
        Carregando preferências...
      </p>
    )
  }

  if (query.isError) {
    return (
      <div className="p-10 text-center">
        <p className="text-sm font-bold text-red-500">Não foi possível carregar as preferências.</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="mt-3 text-sm font-semibold text-primary cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  const ordered = orderedTypes(saved)
  const types = partner
    ? ordered.filter((type) => PARTNER_NOTIFICATION_TYPES.includes(type as NotificationType))
    : ordered

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted font-medium">
        Escolha por onde quer receber cada aviso. Avisos que pedem uma ação sua ficam sempre ligados
        no sistema; o push é configurado no aplicativo.
      </p>

      <div className="overflow-hidden rounded-[28px] border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead className="bg-card/60 border-b border-border/60">
              <tr>
                <th className="px-6 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Notificação
                </th>
                {CHANNELS.map(({ channel, header }) => (
                  <th
                    key={channel}
                    className="px-6 py-3.5 text-center text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 bg-surface">
              {types.map((type) => (
                <tr key={type}>
                  <td className="px-6 py-4 text-sm font-bold text-text-base">
                    {notificationTypeLabel(type)}
                  </td>
                  {CHANNELS.map(({ channel, suffix }) => {
                    const key = preferenceKey(type, channel)
                    const preference = byKey.get(key)
                    if (!preference) {
                      return (
                        <td key={channel} className="px-6 py-4 text-center text-text-muted">
                          —
                        </td>
                      )
                    }
                    // A célula travada mostra sempre o valor salvo: um rascunho de
                    // antes de a matriz marcá-la travada não vale mais.
                    const checked = preference.locked
                      ? preference.enabled
                      : (draft[key] ?? preference.enabled)
                    const readOnly = channel === 'PUSH'
                    const disabled = preference.locked || readOnly || save.isPending
                    const title = preference.locked
                      ? 'Este aviso pede uma ação sua e fica sempre ligado no sistema.'
                      : readOnly
                        ? 'O push é configurado no aplicativo.'
                        : undefined
                    return (
                      <td key={channel} className="px-6 py-4 text-center">
                        <input
                          type="checkbox"
                          role="switch"
                          aria-label={`${notificationTypeLabel(type)} ${suffix}`}
                          aria-checked={checked}
                          checked={checked}
                          disabled={disabled}
                          title={title}
                          onChange={(event) =>
                            setDraft((prev) => ({ ...prev, [key]: event.target.checked }))
                          }
                          className="size-4 accent-primary cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => save.mutate(changes)}
          disabled={changes.length === 0 || save.isPending}
          className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        >
          {save.isPending ? 'Salvando...' : 'Salvar preferências'}
        </button>
      </div>
    </div>
  )
}
