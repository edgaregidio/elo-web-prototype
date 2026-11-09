import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/api-error'
import { describeIssueVoucherError } from './issue-voucher-error'

function apiError(status: number, code?: string, serverMessage?: string) {
  return new ApiError({
    message: `A API respondeu com status ${status}`,
    status,
    code,
    serverMessage,
  })
}

describe('describeIssueVoucherError', () => {
  it('BENEFIT_NOT_ELIGIBLE_FOR_KIND nomeia o tipo do beneficiário', () => {
    const { title, description } = describeIssueVoucherError(
      apiError(422, 'BENEFIT_NOT_ELIGIBLE_FOR_KIND'),
      'COMPANY',
    )

    expect(title).toBe('Benefício não elegível')
    expect(description).toContain('PJ')
  })

  it('BENEFIT_NOT_ELIGIBLE_FOR_KIND sem beneficiário conhecido não quebra a frase', () => {
    const { description } = describeIssueVoucherError(
      apiError(422, 'BENEFIT_NOT_ELIGIBLE_FOR_KIND'),
      undefined,
    )

    expect(description).toContain('este tipo')
  })

  it.each([
    // A API em produção ainda o emite até o rollout da lista (PP-217); sai do
    // dicionário no PP-218, junto com o `valueTierCents` deprecated.
    ['BENEFIT_NOT_PRICED', /sem valor/i],
    ['ESTABLISHMENT_DEACTIVATED', /desativado/i],
    ['STRUCTURE_MISMATCH', /unidade.*empresa/i],
    ['FORBIDDEN_STRUCTURE', /vínculo/i],
  ])('%s vira uma frase que diz a causa', (code, pattern) => {
    const { description } = describeIssueVoucherError(apiError(422, code), 'COUPLE')

    expect(description).toMatch(pattern)
  })

  // Os dois códigos de vínculo (escopo por vínculo, PR #66) têm título
  // próprio: é a pergunta que o formulário deixou de fazer.
  it.each([
    ['SALES_UNIT_REQUIRED', 'Sala de vendas obrigatória', /mais de uma sala de vendas/],
    ['ISSUER_COMPANY_REQUIRED', 'Empresa emissora obrigatória', /mais de uma empresa/],
    ['VOUCHER_VALUE_REQUIRED', 'Escolha o valor', /mais de um valor/],
    ['VOUCHER_VALUE_NOT_ALLOWED', 'Valor fora da lista', /Escolha um dos valores/],
  ])('%s vira "%s"', (code, title, pattern) => {
    const result = describeIssueVoucherError(apiError(422, code), 'COUPLE')

    expect(result.title).toBe(title)
    expect(result.description).toMatch(pattern)
  })

  // O `code` pode vir só no corpo (é assim que o api-client constrói o erro).
  it('lê o código do responseBody quando não veio explícito', () => {
    const err = new ApiError({
      message: 'A API respondeu com status 422',
      status: 422,
      responseBody: { code: 'SALES_UNIT_REQUIRED', message: 'salesUnitId is required' },
    })

    expect(describeIssueVoucherError(err, 'COUPLE').title).toBe('Sala de vendas obrigatória')
  })

  it('403 sem código fala de permissão, não de status HTTP', () => {
    const { description } = describeIssueVoucherError(apiError(403), 'COUPLE')

    expect(description).toMatch(/permissão/i)
    expect(description).not.toMatch(/status 403/)
  })

  it('404 diz que benefício ou beneficiário não existe mais', () => {
    const { description } = describeIssueVoucherError(apiError(404), 'COUPLE')

    expect(description).toMatch(/não (foi )?encontrad/i)
  })

  // A regressão que motivou este arquivo: a descrição do toast era
  // `err.message`, que é a frase INTERNA do client.
  it('nunca mostra "A API respondeu com status N" ao operador', () => {
    const { description } = describeIssueVoucherError(apiError(500), 'COUPLE')

    expect(description).not.toMatch(/A API respondeu/)
    expect(description).toMatch(/não foi possível emitir/i)
  })

  it('erro que não é ApiError cai no fallback da operação', () => {
    const { title, description } = describeIssueVoucherError(new Error('boom'), 'COUPLE')

    expect(title).toBe('Erro ao emitir voucher')
    expect(description).toMatch(/não foi possível emitir/i)
  })

  // PP-147, seção Erros: textos aceitos pela GAV.
  it.each([
    [
      409,
      'VOUCHER_IN_USE',
      'Este voucher está em validação no parceiro agora. Tente novamente em alguns minutos.',
    ],
    [
      409,
      'VOUCHER_NOT_ACTIVE',
      'O voucher escolhido para trocar já não está ativo. Escolha de novo na lista atualizada.',
    ],
    [409, 'REPLACE_BENEFICIARY_MISMATCH', 'O voucher escolhido é de outro beneficiário.'],
  ])('%i %s usa o texto do PP-147', (status, code, text) => {
    expect(describeIssueVoucherError(apiError(status, code), 'COUPLE').description).toBe(text)
  })

  it('422 JUSTIFICATION_REQUIRED pede 15 a 500 caracteres, com título próprio', () => {
    const result = describeIssueVoucherError(apiError(422, 'JUSTIFICATION_REQUIRED'), 'COUPLE')

    expect(result.title).toBe('Justificativa obrigatória')
    expect(result.description).toBe('Informe a justificativa (15 a 500 caracteres).')
  })

  it('403 REPLACE_RESTRICTED_TO_CENTRAL tem título próprio e não cai no 403 genérico', () => {
    const result = describeIssueVoucherError(
      apiError(403, 'REPLACE_RESTRICTED_TO_CENTRAL'),
      'COUPLE',
    )

    expect(result.title).toBe('Troca restrita à central')
    expect(result.description).not.toMatch(/permissão para emitir/i)
  })
})
