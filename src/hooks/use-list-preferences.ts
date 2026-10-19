import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../lib/query/query-keys'
import {
  deleteListPreferenceApi,
  fetchListPreferencesApi,
  putListPreferenceApi,
  type ListPreference,
} from '../lib/list-preferences/list-preferences-api'
import type { ListId } from '../components/list/list-ids'
import { useDebouncedValue } from './use-debounced-value'

export interface UseListPreferencesResult {
  columnOrder: string[] | undefined
  hiddenColumns: string[]
  setPreference(next: ListPreference): void
  resetToDefault(): void
  isLoading: boolean
}

export function useListPreferences(listId: ListId): UseListPreferencesResult {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.listPreferences.all,
    queryFn: fetchListPreferencesApi,
  })

  const saved = data?.[listId]
  // `null` is a distinct sentinel from `undefined`: `undefined` means "no
  // local override, fall through to `saved`"; `null` means "explicitly
  // reset — show nothing, even though `saved` hasn't caught up yet (the
  // delete mutation is still in flight)." Collapsing these into one
  // `undefined` state (the original design) makes `resetToDefault` a no-op
  // until the DELETE resolves and invalidates `saved`, which is wrong: the
  // reset must be visible synchronously.
  const [local, setLocal] = useState<ListPreference | null | undefined>(undefined)
  // Reset the local override whenever the server value for THIS listId
  // changes identity (first load, or another tab's write refetched in) —
  // not on every render, so an in-progress local edit survives re-renders.
  const savedRef = useRef(saved)
  useEffect(() => {
    if (savedRef.current !== saved) {
      savedRef.current = saved
      setLocal(undefined)
    }
  }, [saved])

  const current = local === null ? undefined : (local ?? saved)
  const debounced = useDebouncedValue(local, 500)

  const putMutation = useMutation({
    mutationFn: (pref: ListPreference) => putListPreferenceApi(listId, pref),
    meta: { skipGlobalErrorToast: true },
    onError: (error) => {
      console.warn(`useListPreferences: failed to save "${listId}"`, error)
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Record<string, ListPreference>>(
        queryKeys.listPreferences.all,
        (prev) => ({ ...prev, [listId]: saved }),
      )
    },
  })

  useEffect(() => {
    // `debounced == null` covers both "no override yet" (`undefined`) and
    // "just reset" (`null`, see above) — neither should trigger a save.
    if (debounced == null) return
    putMutation.mutate(debounced)
    // `putMutation` intentionally excluded — a new mutation identity every
    // render would refire this effect without the debounced value changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  const deleteMutation = useMutation({
    mutationFn: () => deleteListPreferenceApi(listId),
    meta: { skipGlobalErrorToast: true },
    onError: (error) => {
      console.warn(`useListPreferences: failed to reset "${listId}"`, error)
    },
    onSuccess: () => {
      queryClient.setQueryData<Record<string, ListPreference>>(
        queryKeys.listPreferences.all,
        (prev) => {
          if (!prev) return prev
          const { [listId]: _removed, ...rest } = prev
          return rest
        },
      )
    },
  })

  return {
    columnOrder: current?.columnOrder,
    hiddenColumns: current?.hiddenColumns ?? [],
    setPreference: (next) => setLocal(next),
    resetToDefault: () => {
      setLocal(null)
      deleteMutation.mutate()
    },
    isLoading,
  }
}
