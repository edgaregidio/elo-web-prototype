import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { isSessionEndError } from '../../../lib/api/api-client'
import { isReportedGlobally, normalizeError, webErrorPresenter } from '../../../lib/errors'
import { getVoucher } from '../../vouchers/api/vouchers-api'
import { consumeVoucher } from '../api/validations-api'
import { isIdempotencyKeyConflict, mayHaveBeenRecorded } from '../validation-failure-policy'
import type { ReadVoucherDetails, ReadVoucherResult, ScanInput } from '../types/validation.types'

/**
 * Baixa do voucher conferido (`POST /validations` CONSUME). Sem confirmação de
 * senha: a sessão identifica quem baixa.
 *
 * A `idempotency_key` nasce com a conferência e é mantida entre tentativas,
 * junto com o `occurred_at` (o corpo precisa ser idêntico para a API reconhecer
 * o replay); só o 409 `IDEMPOTENCY_KEY_CONFLICT` troca os dois (e desfaz a
 * dúvida). Falha de
 * rede/servidor deixa `maybeRecorded`. Depois do `SUCCESS`, `GET /vouchers/:id`
 * completa os dados, com fallback para o voucher da leitura.
 */
export function useConsumeVoucher(scan: ScanInput, previewed: ReadVoucherDetails) {
  const keyRef = useRef<string>(crypto.randomUUID())
  const occurredAtRef = useRef<string | null>(null)
  const [maybeRecorded, setMaybeRecorded] = useState(false)

  const mutation = useMutation({
    mutationFn: async (): Promise<ReadVoucherResult> => {
      // Fixado na 1ª tentativa: o retry com a mesma chave leva o mesmo corpo.
      const occurredAt = (occurredAtRef.current ??= new Date().toISOString())
      const result = await consumeVoucher({
        ...scan,
        idempotency_key: keyRef.current,
        occurred_at: occurredAt,
      })
      if (!result.voucher) return result
      try {
        return { ...result, voucher_details: await getVoucher(result.voucher.id) }
      } catch {
        // A baixa já ocorreu: só os detalhes não carregaram. Segue com os da
        // leitura (o mesmo voucher) e o status que veio do POST.
        if (previewed.id !== result.voucher.id) return result
        const consumedAt =
          result.outcome === 'SUCCESS'
            ? result.replayed
              ? previewed.consumedAt
              : occurredAt
            : previewed.consumedAt
        return {
          ...result,
          voucher_details: { ...previewed, status: result.voucher.status, consumedAt },
        }
      }
    },
    meta: { skipGlobalErrorToast: true },
    onSuccess: () => setMaybeRecorded(false),
    onError: (error) => {
      // A sessão acabou no meio da baixa: o api-client já encerrou.
      if (isSessionEndError(error)) return
      const appError = normalizeError(error)
      if (isIdempotencyKeyConflict(appError)) {
        // Nada foi gravado com essa chave: a próxima tentativa vai com chave nova.
        keyRef.current = crypto.randomUUID()
        occurredAtRef.current = null
        setMaybeRecorded(false)
      } else if (mayHaveBeenRecorded(appError)) {
        setMaybeRecorded(true)
      }
      // Rede/servidor: o banner global já cobre; a conferência avisa da incerteza.
      if (isReportedGlobally(error)) return
      webErrorPresenter.present(appError, { title: 'Não foi possível dar baixa' })
    },
  })

  return { ...mutation, maybeRecorded, idempotencyKey: () => keyRef.current }
}
