import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'

export interface UpdateBeneficiaryErrorMessage {
  title: string
  description: string
}

/**
 * Traduz a recusa de `PATCH /beneficiaries/:id`. Os quatro códigos do
 * write-through de casal (`couple-write-through.service.ts`) pedem ações
 * diferentes do operador — corrigir um campo, repetir, desistir — e é isso
 * que título e descrição têm que dizer; o genérico "não foi possível
 * atualizar" escondia qual das três era.
 */
export function describeUpdateBeneficiaryError(err: unknown): UpdateBeneficiaryErrorMessage {
  const code = err instanceof ApiError ? err.code : undefined

  if (code === 'TSE_WRITE_UNAVAILABLE') {
    return {
      title: 'TSE indisponível',
      description: 'O TSE não respondeu e nada foi gravado. Tente de novo em instantes.',
    }
  }

  if (code === 'TSE_WRITE_REJECTED') {
    const detalhe = err instanceof ApiError ? err.serverMessage : undefined
    return {
      title: 'TSE recusou a alteração',
      description: detalhe
        ? `O TSE recusou a alteração: ${detalhe}`
        : 'O TSE recusou a alteração. Repetir o mesmo pedido produz a mesma recusa.',
    }
  }

  return {
    title: 'Erro ao atualizar',
    description: describeApiError(err, {
      byCode: {
        ...COMMON_API_ERROR_MESSAGES,
        COUPLE_PHONE_NOT_BRAZILIAN:
          'O telefone precisa ser um número brasileiro com DDD (ex.: (62) 99999-0000).',
        COUPLE_NAME_IS_DERIVED:
          'O nome do casal é derivado dos dois parceiros: edite Parceiro 1 e Parceiro 2.',
      },
      byStatus: {
        400: 'Revise os campos: o servidor recusou o corpo da alteração.',
        403: 'Seu usuário não tem permissão para editar beneficiários.',
        404: 'Este beneficiário não existe mais. Atualize a lista.',
      },
      fallback: 'Não foi possível atualizar o beneficiário.',
    }),
  }
}
