import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'

/**
 * Traduz a recusa de `POST /vouchers/{id}/cancel` (PP-131/PP-448) para o
 * operador. Os quatro códigos são os 409 dedicados que `CancelVoucherService`
 * lança — um por status que impede o cancelamento.
 */
export function describeCancelVoucherError(err: unknown): string {
  return describeApiError(err, {
    byCode: {
      ...COMMON_API_ERROR_MESSAGES,
      VOUCHER_ALREADY_CONSUMED: 'Este voucher já foi consumido e não pode mais ser cancelado.',
      VOUCHER_ALREADY_CANCELLED: 'Este voucher já está cancelado.',
      VOUCHER_IN_USE: 'Este voucher está reservado no balcão agora e não pode ser cancelado.',
      VOUCHER_NOT_ACTIVE: 'Este voucher não está mais em um status que permite cancelamento.',
    },
    byStatus: {
      403: 'Seu usuário não tem permissão para cancelar vouchers.',
      404: 'Este voucher não existe mais. Atualize a página.',
    },
    fallback: 'Não foi possível cancelar o voucher. Tente novamente em instantes.',
  })
}
