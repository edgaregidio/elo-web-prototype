import {
  useQuery,
  useQueryClient,
  type Query,
} from "@tanstack/react-query"
import { getHealth } from "../api/get-health"
import { queryKeys } from "../../../lib/query/query-keys"
import type {
  ApplicationHealthStatus,
  HealthResponse,
} from "../types/health.types"
import { useCallback } from "react"

const HEALTHY_INTERVAL_MS = 45_000
const OFFLINE_INTERVAL_MS = 30_000

const HEALTH_RETRY_DELAYS_MS = [
  2_000,
  5_000,
  10_000,
  20_000,
  30_000,
] as const

export function getHealthRefetchInterval(
  query: Query<HealthResponse, Error>,
): number | false {
  const { status, fetchStatus } = query.state

  /*
   * O TanStack Query já pausa consultas no modo online quando detecta
   * ausência de conexão. Não precisamos manter polling em background.
   */
  if (fetchStatus === "paused") {
    return false
  }

  if (status === "error") {
    return OFFLINE_INTERVAL_MS
  }

  return HEALTHY_INTERVAL_MS
}

export function getApplicationHealthStatus(params: {
  isPending: boolean
  isError: boolean
  data?: HealthResponse
}): ApplicationHealthStatus {
  const { isPending, isError, data } = params

  if (isPending) {
    return "checking"
  }

  if (isError) {
    return "offline"
  }

  if (data?.status !== "ok") {
    return "degraded"
  }

  const hasFailedDependency = Object.values(data.checks ?? {}).some(
    (status) => status !== "ok",
  )

  if (hasFailedDependency) {
    return "degraded"
  }

  return "online"
}

export function useHealth() {
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: queryKeys.health.readiness(),

    queryFn: ({ signal }) => {
      return getHealth(signal)
    },

    staleTime: 0,
    gcTime: Number.POSITIVE_INFINITY,

    refetchInterval: getHealthRefetchInterval,

    // Não consultar continuamente com a aba escondida.
    refetchIntervalInBackground: false,

    // Verifica imediatamente ao retornar à aplicação.
    refetchOnWindowFocus: "always",

    // Verifica imediatamente quando a conexão retorna.
    refetchOnReconnect: "always",

    retry: (failureCount) => {
      if (import.meta.env.MODE === "test") return false
      return failureCount < HEALTH_RETRY_DELAYS_MS.length
    },

    retryDelay: (attemptIndex) => {
      if (import.meta.env.MODE === "test") return 0
      return (
        HEALTH_RETRY_DELAYS_MS[attemptIndex] ??
        HEALTH_RETRY_DELAYS_MS.at(-1) ??
        30_000
      )
    },
  })

  const status = getApplicationHealthStatus({
    isPending: query.isPending,
    isError: query.isError,
    data: query.data,
  })

  const checkNow = useCallback(async (): Promise<void> => {
    await queryClient.refetchQueries({
      queryKey: queryKeys.health.readiness(),
      exact: true,
    })
  }, [queryClient])

  return {
    ...query,
    status,
    isAvailable: status === "online" || status === "degraded",
    checkNow,
  }
}
