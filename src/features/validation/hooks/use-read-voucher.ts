import { useMutation } from '@tanstack/react-query'
import { isSessionEndError } from '../../../lib/api/api-client'
import { isReportedGlobally, normalizeError, webErrorPresenter } from '../../../lib/errors'
import { readVoucher } from '../api/validations-api'
import type { ScanInput } from '../types/validation.types'

/**
 * Leitura de um voucher (`POST /validations` READ). Cada leitura leva uma
 * `idempotency_key` nova. O erro é apresentado aqui (toast via
 * `webErrorPresenter`); a flag evita o segundo toast do default global.
 */
export function useReadVoucher() {
  return useMutation({
    mutationFn: (scan: ScanInput) =>
      readVoucher({
        ...scan,
        idempotency_key: crypto.randomUUID(),
        occurred_at: new Date().toISOString(),
      }),
    meta: { skipGlobalErrorToast: true },
    onError: (error) => {
      // A sessão acabou no meio da leitura: o api-client já encerrou.
      if (isSessionEndError(error)) return
      // Rede/servidor: o banner global já cobre (como `notifyApiError`).
      if (isReportedGlobally(error)) return
      webErrorPresenter.present(normalizeError(error), { title: 'Não foi possível ler o voucher' })
    },
  })
}
