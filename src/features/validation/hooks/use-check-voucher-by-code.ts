import { useMutation } from '@tanstack/react-query'
import { isSessionEndError } from '../../../lib/api/api-client'
import { isReportedGlobally, normalizeError, webErrorPresenter } from '../../../lib/errors'
import { readVoucher } from '../api/validations-api'

/**
 * Consulta por código (PP-672): `POST /validations` com `action: 'READ'`,
 * `method: 'CODE'` (op `validation.read`) e `idempotency_key` nova a cada
 * consulta. Nunca emite `CONSUME`. O erro é apresentado aqui (toast); a flag
 * evita o segundo toast do default global.
 */
export function useCheckVoucherByCode() {
  return useMutation({
    mutationFn: (code: string) =>
      readVoucher({
        method: 'CODE',
        code,
        idempotency_key: crypto.randomUUID(),
        occurred_at: new Date().toISOString(),
      }),
    meta: { skipGlobalErrorToast: true },
    onError: (error) => {
      if (isSessionEndError(error)) return
      if (isReportedGlobally(error)) return
      webErrorPresenter.present(normalizeError(error), {
        title: 'Não foi possível consultar o voucher',
      })
    },
  })
}
