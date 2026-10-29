import { ApiError } from '../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../lib/api/describe-api-error'
import {
  BENEFICIARY_KIND_LABELS,
  type BeneficiaryKind,
} from '../beneficiaries/types/beneficiary.types'

export interface IssueVoucherErrorMessage {
  title: string
  description: string
}

/**
 * Códigos cuja recusa merece TÍTULO próprio — o operador tem que ver de cara
 * qual pergunta ficou sem resposta. Os dois de vínculo só aparecem se o
 * vínculo mudou entre o `/auth/me` e o envio (ou se a consulta de salas
 * falhou): o formulário de emissão já pergunta o que a API exige.
 */
const TITLED_ISSUE_ERRORS: Record<string, IssueVoucherErrorMessage> = {
  SALES_UNIT_REQUIRED: {
    title: 'Sala de vendas obrigatória',
    description:
      'Seu vínculo cobre mais de uma sala de vendas. Escolha em qual delas este voucher de casal está sendo emitido.',
  },
  VOUCHER_VALUE_REQUIRED: {
    title: 'Escolha o valor',
    description: 'Este benefício tem mais de um valor possível. Escolha um antes de emitir.',
  },
  VOUCHER_VALUE_NOT_ALLOWED: {
    title: 'Valor fora da lista',
    description: 'Escolha um dos valores oferecidos por este benefício.',
  },
  ISSUER_COMPANY_REQUIRED: {
    title: 'Empresa emissora obrigatória',
    description:
      'Seu vínculo cobre mais de uma empresa. Escolha por qual delas este voucher está sendo emitido.',
  },
  // PP-144: a tela já busca os vouchers ativos antes de emitir e mostra a
  // justificativa de antemão; este título só aparece numa corrida real (um
  // voucher ativo surgiu entre a consulta e o envio).
  JUSTIFICATION_REQUIRED: {
    title: 'Justificativa obrigatória',
    description: 'Informe a justificativa (15 a 500 caracteres).',
  },
  REPLACE_RESTRICTED_TO_CENTRAL: {
    title: 'Troca restrita à central',
    description: 'Só uma conta da central pode trocar um voucher ativo por outro.',
  },
}

/**
 * Traduz a recusa de `POST /vouchers` para o operador. Vive aqui, e não em
 * cada página, porque Beneficiários e Vouchers emitem pela MESMA rota e
 * recebem os MESMOS códigos — duas cópias já divergiram uma vez.
 *
 * Os códigos são os que `issue-voucher.service.ts` do voucher-api lança;
 * cada um pede uma ação diferente do operador, e é isso que a frase diz.
 */
export function describeIssueVoucherError(
  err: unknown,
  beneficiaryKind: BeneficiaryKind | undefined,
): IssueVoucherErrorMessage {
  const code = err instanceof ApiError ? err.code : undefined

  const titled = code ? TITLED_ISSUE_ERRORS[code] : undefined
  if (titled) return titled

  const alvo = beneficiaryKind ? BENEFICIARY_KIND_LABELS[beneficiaryKind] : 'este tipo'

  const description = describeApiError(err, {
    byCode: {
      ...COMMON_API_ERROR_MESSAGES,
      BENEFIT_NOT_ELIGIBLE_FOR_KIND:
        `Este benefício não pode ser emitido para beneficiário ${alvo}. ` +
        'Escolha um benefício que atenda a este tipo de beneficiário.',
      // A API em produção ainda emite este código até o rollout da lista de
      // valores (PP-217); ele sai do dicionário no PP-218, junto com o
      // `valueTierCents` deprecated (backlog 2026-10-01, frente L).
      BENEFIT_NOT_PRICED:
        'Este benefício está sem valor definido, então não há o que carimbar no voucher.',
      ESTABLISHMENT_DEACTIVATED:
        'O estabelecimento deste benefício está desativado e não pode receber emissões.',
      STRUCTURE_MISMATCH: 'A unidade informada não pertence à empresa emissora.',
      FORBIDDEN_STRUCTURE: 'A empresa ou unidade informada está fora do seu vínculo.',
      // PP-144 (troca, `replaceVoucherId`).
      REPLACE_BENEFICIARY_MISMATCH: 'O voucher escolhido é de outro beneficiário.',
      VOUCHER_IN_USE:
        'Este voucher está em validação no parceiro agora. Tente novamente em alguns minutos.',
      // Ajuste 29/10 (dono, PP-147): na emissão, este código só sai da troca
      // (`replaceVoucherId`) — e o modal já refaz a lista sozinho.
      VOUCHER_NOT_ACTIVE:
        'O voucher escolhido para trocar já não está ativo. Escolha de novo na lista atualizada.',
    },
    byStatus: {
      403: 'Seu usuário não tem permissão para emitir vouchers para este benefício.',
      404: 'Benefício ou beneficiário não encontrado. Atualize a lista e tente de novo.',
    },
    fallback: 'Não foi possível emitir o voucher. Tente novamente em instantes.',
  })

  const title =
    code === 'BENEFIT_NOT_ELIGIBLE_FOR_KIND' ? 'Benefício não elegível' : 'Erro ao emitir voucher'

  return { title, description }
}
