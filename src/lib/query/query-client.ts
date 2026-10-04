import { QueryClient } from '@tanstack/react-query'
import { SessionGoneError } from '../api/api-client'
import { ApiError } from '../api/api-error'

function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) {
    return false
  }

  // Sem sessão aqui (logout, outra conta): repetir não muda nada.
  if (error instanceof SessionGoneError) return false

  // Erro que se declara não-repetível (ex.: resposta em formato
  // desconhecido): tentar de novo não muda nada, só atrasa o aviso.
  if ((error as { retryable?: unknown } | null)?.retryable === false) {
    return false
  }

  if (!(error instanceof ApiError)) {
    return failureCount < 2
  }

  // Não repetir erros causados pelo cliente ou autenticação.
  if (error.status !== undefined && error.status >= 400 && error.status < 500) {
    return false
  }

  return true
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,

      retry: shouldRetryRequest,

      retryDelay: (attemptIndex) => {
        return Math.min(1_000 * 2 ** attemptIndex, 10_000)
      },

      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchOnMount: true,

      /**
       * Por padrão, consultas são pausadas quando o TanStack Query considera
       * que o navegador está offline.
       */
      networkMode: 'online',
    },

    mutations: {
      retry: false,
      networkMode: 'online',
    },
  },
})
