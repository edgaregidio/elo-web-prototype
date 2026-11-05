import { MutationCache, QueryClient } from '@tanstack/react-query'
import { isReportedGlobally, isRetryable, normalizeError, webErrorPresenter } from '../errors'
import { SessionGoneError } from '../api/api-client'

declare module '@tanstack/react-query' {
  interface Register {
    /**
     * Deliberadamente NÃO é `AppError`. `api-client.ts` continua lançando
     * `ApiError` de verdade (Decisão D1) — `AppError` só existe depois de
     * `normalizeError()`, na borda. Declarar `defaultError: AppError` aqui
     * mentiria pro compilador: todo `onError` que faz `err instanceof
     * ApiError` (ex.: `Vouchers.tsx`, `Beneficiaries.tsx`) veria `err`
     * estaticamente tipado como `AppError`, e como `AppError.kind` e
     * `ApiError.kind` são tipos incompatíveis, o TS reduz a interseção a
     * `never` e apaga `.status`/`.code` — foi exatamente o que quebrou ao
     * tentar declarar isso. Deixa no default (`Error`) do TanStack Query.
     */
    mutationMeta: {
      /** Ver Decisão D6 do `design.md` — evita toast dobrado quando a mutation já trata seu próprio erro. */
      skipGlobalErrorToast?: boolean
    }
  }
}

function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) {
    return false
  }

  // Sem sessão aqui (logout, outra conta entrou): repetir não muda nada.
  if (error instanceof SessionGoneError) return false

  return isRetryable(normalizeError(error))
}

/**
 * O default global de erro de mutation, exportado para um teste montar um
 * `QueryClient` com o MESMO `MutationCache` da aplicação e provar que uma
 * mutation com `onError` próprio não dobra o toast (`meta.skipGlobalErrorToast`).
 */
export const presentMutationErrorGlobally: NonNullable<
  ConstructorParameters<typeof MutationCache>[0]
>['onError'] = (error, _variables, _context, mutation) => {
  if (mutation.meta?.skipGlobalErrorToast || isReportedGlobally(error)) return
  webErrorPresenter.present(normalizeError(error))
}

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    /**
     * Default global de apresentação de erro de mutation (`error-presentation`
     * capability). As mutations que já tratam seu próprio erro (todas as 17
     * existentes hoje, ver `design.md` Decisão D6) marcam
     * `meta.skipGlobalErrorToast: true` e continuam com o comportamento que já
     * tinham — sem isso o toast dobraria, porque o `onError` da própria
     * mutation também roda. Este default só passa a valer, na prática, para
     * mutations futuras que não escrevam `onError` próprio.
     *
     * A segunda guarda (`isReportedGlobally`) é a mesma que `notifyApiError`
     * já aplica: uma mutation SEM `onError` próprio que falha por rede,
     * timeout ou 5xx já levantou o banner `SystemUnavailable` dentro do
     * `api-client.ts` — sem isto, este default ainda mostraria o toast de
     * "Falha de conexão"/"Instabilidade no sistema" em cima do banner,
     * exatamente a duplicação que o PR quer evitar.
     */
    onError: presentMutationErrorGlobally,
  }),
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
