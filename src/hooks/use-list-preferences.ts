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
  viewMode: 'table' | 'cards' | undefined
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
  // changes identity from OUTSIDE this hook (first load, a refetch bringing
  // in another tab's write, or a different `listId`) — not on every render,
  // so an in-progress local edit survives re-renders.
  //
  // This hook's own cache writes (`onSuccess` of PUT/DELETE, below) must NOT
  // count as such a change: by the time a save resolves the user may already
  // have made a newer edit (`local`) that is still waiting on the debounce,
  // and clearing `local` there would revert the screen to the older saved
  // value AND cancel the newer save (final review, achado 1). `writeOwn`
  // records the post-write value in `savedRef` so the effect sees no change.
  const savedRef = useRef(saved)
  useEffect(() => {
    if (savedRef.current !== saved) {
      savedRef.current = saved
      setLocal(undefined)
    }
  }, [saved])

  type AllPreferences = Record<string, ListPreference> | undefined
  const writeOwn = (updater: (prev: AllPreferences) => AllPreferences) => {
    queryClient.setQueryData<Record<string, ListPreference>>(queryKeys.listPreferences.all, updater)
    // Read back (not the value we passed): `setQueryData` applies structural
    // sharing, so the stored object may not be the one we built.
    savedRef.current = queryClient.getQueryData<Record<string, ListPreference>>(
      queryKeys.listPreferences.all,
    )?.[listId]
  }

  const current = local === null ? undefined : (local ?? saved)
  const debounced = useDebouncedValue(local, 500)

  const putMutation = useMutation({
    mutationFn: (pref: ListPreference) => putListPreferenceApi(listId, pref),
    meta: { skipGlobalErrorToast: true },
    onError: (error) => {
      console.warn(`useListPreferences: failed to save "${listId}"`, error)
    },
    onSuccess: (saved) => {
      writeOwn((prev) => ({ ...prev, [listId]: saved }))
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
      writeOwn((prev) => {
        if (!prev) return prev
        const { [listId]: _removed, ...rest } = prev
        return rest
      })
    },
  })

  return {
    columnOrder: current?.columnOrder,
    hiddenColumns: current?.hiddenColumns ?? [],
    viewMode: current?.viewMode,
    setPreference: (next) => setLocal(next),
    resetToDefault: () => {
      setLocal(null)
      deleteMutation.mutate()
    },
    isLoading,
  }
}
