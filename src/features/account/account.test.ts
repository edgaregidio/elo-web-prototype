import { describe, expect, it } from 'vitest'
import {
  adjustmentBlockers,
  currentMonth,
  defaultAdjustmentDate,
  describeEntry,
  exportFiltersFrom,
  formatEntryAmount,
  hasAccountValues,
  isScopedAccount,
  occurredAtForAdjustment,
  parseReaisToCents,
  readBalance,
} from './account'
import type { AccountEntry, AccountSummary } from './types/account.types'

const entry = (overrides: Partial<AccountEntry> = {}): AccountEntry => ({
  id: 'e1',
  occurredAt: '2026-06-05T12:00:00.000Z',
  period: '2026-06',
  direction: 'CREDIT',
  kind: 'VOUCHER_CONSUMED',
  amountCents: 5000,
  quantity: 1,
  quantitative: false,
  balanceAfterCents: 12000,
  note: null,
  createdByUserId: null,
  voucher: null,
  exception: null,
  statement: null,
  ...overrides,
})

describe('currentMonth', () => {
  it('é o mês local, com zero à esquerda', () => {
    expect(currentMonth(new Date(2026, 2, 9))).toBe('2026-03')
    expect(currentMonth(new Date(2026, 10, 30))).toBe('2026-11')
  })
})

describe('describeEntry', () => {
  it('descreve um consumo pelo voucher e pelo beneficiário', () => {
    const text = describeEntry(
      entry({ voucher: { id: 'v', code: 'K7M2QX', beneficiaryName: 'Maria Silva' } }),
    )
    expect(text).toBe('Consumo de voucher — K7M2QX · Maria Silva')
  })

  it('acrescenta o benefício ao lado do beneficiário, quando o voucher o resolve', () => {
    const text = describeEntry(
      entry({
        voucher: {
          id: 'v',
          code: 'K7M2QX',
          beneficiaryName: 'Maria Silva',
          benefitName: 'Vale alimentação',
        },
      }),
    )
    expect(text).toBe('Consumo de voucher — K7M2QX · Maria Silva · Vale alimentação')
  })

  it('sem código (sem canConsumeByCode) identifica por casal, benefício e data', () => {
    const text = describeEntry(
      entry({
        occurredAt: '2026-10-12T15:00:00.000Z',
        voucher: { id: 'v', beneficiaryName: 'Maria Silva', benefitName: 'Vale' },
      }),
    )
    expect(text).toBe('Consumo de voucher — Maria Silva · Vale · 12/10/2026')
  })

  it('cai para o tipo sozinho quando o voucher não resolve, sem inventar código', () => {
    expect(describeEntry(entry({ voucher: { id: 'v' } }))).toBe('Consumo de voucher')
  })

  it('descreve a exceção pelo protocolo', () => {
    const text = describeEntry(
      entry({ kind: 'EXCEPTION_SETTLED', exception: { id: 'x', protocolCode: '100001' } }),
    )
    expect(text).toBe('Exceção aprovada — protocolo 100001')
  })

  it('descreve o pagamento pelo período do extrato quitado', () => {
    const text = describeEntry(
      entry({
        kind: 'STATEMENT_PAID',
        direction: 'DEBIT',
        statement: { id: 's', period: '2026-05', status: 'PAID' },
      }),
    )
    expect(text).toBe('Pagamento de extrato — período 2026-05')
  })

  it('acrescenta a empresa faturada ao pagamento, quando o extrato a congelou', () => {
    const text = describeEntry(
      entry({
        kind: 'STATEMENT_PAID',
        direction: 'DEBIT',
        statement: {
          id: 's',
          period: '2026-05',
          status: 'PAID',
          billedCompanyName: 'UAU Comércio Ltda',
        },
      }),
    )
    expect(text).toBe('Pagamento de extrato — período 2026-05 · UAU Comércio Ltda')
  })

  it('descreve o ajuste pela justificativa', () => {
    const text = describeEntry(
      entry({ kind: 'MANUAL_ADJUSTMENT', note: 'Desconto negociado em reunião' }),
    )
    expect(text).toBe('Ajuste manual — Desconto negociado em reunião')
  })
})

describe('formatEntryAmount', () => {
  it('a entrada leva sinal positivo', () => {
    expect(formatEntryAmount(entry({ amountCents: 5000 }))).toMatch(/^\+.*50,00$/)
  })

  it('a saída leva sinal negativo', () => {
    expect(formatEntryAmount(entry({ direction: 'DEBIT', amountCents: 1000 }))).toMatch(
      /^-.*10,00$/,
    )
  })

  it('a linha quantitativa não tem valor', () => {
    expect(formatEntryAmount(entry({ quantitative: true, amountCents: 0 }))).toBeNull()
  })
})

describe('readBalance', () => {
  it('um saldo positivo é o que o parceiro tem a receber', () => {
    const reading = readBalance(13500)
    expect(reading.label).toBe('A receber pelo parceiro')
    expect(reading.value).toMatch(/135,00/)
    expect(reading.isCredit).toBe(false)
  })

  it('um saldo negativo é crédito da GAV, e o valor sai sem o sinal', () => {
    const reading = readBalance(-2500)
    expect(reading.label).toBe('Crédito da GAV com o parceiro')
    expect(reading.value).toMatch(/25,00/)
    expect(reading.value).not.toContain('-')
    expect(reading.isCredit).toBe(true)
  })

  it('zero é a receber zero, não crédito', () => {
    expect(readBalance(0).isCredit).toBe(false)
  })
})

describe('hasAccountValues', () => {
  const base: AccountSummary = {
    establishmentId: 'e',
    period: '2026-06',
    asOf: '2026-06-30T00:00:00.000Z',
    creditCount: 1,
    debitCount: 0,
    quantitativeCount: 0,
  }

  it('é verdadeiro quando a chave de valor está presente — inclusive com saldo zero', () => {
    expect(hasAccountValues({ ...base, currentBalanceCents: 0 })).toBe(true)
  })

  it('é falso quando a chave está AUSENTE: zero é um valor, ausente é "não sei"', () => {
    expect(hasAccountValues(base)).toBe(false)
    expect(hasAccountValues(undefined)).toBe(false)
  })

  it('resposta só com currentBalanceCents: há valores, e as demais chaves continuam ausentes', () => {
    const onlyCurrent: AccountSummary = { ...base, currentBalanceCents: 5000 }
    expect(hasAccountValues(onlyCurrent)).toBe(true)
    expect(onlyCurrent).not.toHaveProperty('openingBalanceCents')
    expect(onlyCurrent).not.toHaveProperty('creditsCents')
    expect(onlyCurrent).not.toHaveProperty('debitsCents')
    expect(onlyCurrent).not.toHaveProperty('closingBalanceCents')
  })

  it('resposta sem nenhuma chave de valor (só contagens): não há valores', () => {
    const countsOnly: AccountSummary = { ...base, creditCount: 7, debitCount: 2 }
    expect(hasAccountValues(countsOnly)).toBe(false)
  })

  it('central recortada (PP-831): somas do período sem saldo nenhum — há valores', () => {
    expect(hasAccountValues({ ...base, scoped: true, creditsCents: 0, debitsCents: 0 })).toBe(true)
  })

  it('central recortada sem permissão monetária: não há valores', () => {
    expect(hasAccountValues({ ...base, scoped: true })).toBe(false)
  })
})

describe('isScopedAccount', () => {
  const base: AccountSummary = {
    establishmentId: 'e',
    period: '2026-06',
    asOf: '2026-06-30T00:00:00.000Z',
    creditCount: 0,
    debitCount: 0,
    quantitativeCount: 0,
  }

  it('só `scoped: true` explícito é a conta recortada', () => {
    expect(isScopedAccount({ ...base, scoped: true })).toBe(true)
    expect(isScopedAccount({ ...base, scoped: false })).toBe(false)
    expect(isScopedAccount(base)).toBe(false)
    expect(isScopedAccount(undefined)).toBe(false)
  })
})

describe('balanceAfterCents ausente (sem permissão monetária)', () => {
  it('a linha continua descrita e com valor; o saldo após não existe e não vira zero', () => {
    const withoutBalance = entry({ balanceAfterCents: undefined })
    expect(withoutBalance).not.toHaveProperty('balanceAfterCents', 0)
    expect(withoutBalance.balanceAfterCents).toBeUndefined()
    expect(formatEntryAmount(withoutBalance)).toMatch(/^\+.*50,00$/)
    expect(describeEntry(withoutBalance)).toContain('Consumo de voucher')
  })
})

describe('parseReaisToCents', () => {
  it.each([
    ['150', 15000],
    ['150,5', 15050],
    ['150,50', 15050],
    ['1.500,50', 150050],
    ['R$ 10,00', 1000],
    ['0,01', 1],
    ['19,90', 1990],
  ])('lê %s como %d centavos', (input, cents) => {
    expect(parseReaisToCents(input)).toBe(cents)
  })

  it.each(['', 'abc', '10,999', '1,2,3', '-5', '10.5', '1.50'])('recusa %j', (input) => {
    expect(parseReaisToCents(input)).toBeNull()
  })
})

describe('adjustmentBlockers', () => {
  const valid = { direction: 'DEBIT' as const, amount: '150,00', note: 'Desconto negociado' }

  it('um rascunho completo não tem impedimento', () => {
    expect(adjustmentBlockers(valid)).toEqual([])
  })

  it('sem justificativa, diz que ela falta', () => {
    expect(adjustmentBlockers({ ...valid, note: '   ' })).toContain(
      'Informe a justificativa do ajuste.',
    )
  })

  it('uma justificativa curta diz o mínimo', () => {
    const reasons = adjustmentBlockers({ ...valid, note: 'ok' })
    expect(reasons.join(' ')).toContain('pelo menos 10 caracteres')
  })

  it('uma justificativa longa demais diz o máximo, em vez de truncar', () => {
    const reasons = adjustmentBlockers({ ...valid, note: 'x'.repeat(501) })
    expect(reasons.join(' ')).toContain('500')
  })

  it('o valor ausente, inválido e zero têm cada um a sua frase', () => {
    expect(adjustmentBlockers({ ...valid, amount: '' })).toContain('Informe o valor do ajuste.')
    expect(adjustmentBlockers({ ...valid, amount: 'abc' }).join(' ')).toContain('não é válido')
    expect(adjustmentBlockers({ ...valid, amount: '0,00' })).toContain(
      'O valor deve ser maior que zero.',
    )
  })

  it('a direção é obrigatória', () => {
    expect(adjustmentBlockers({ ...valid, direction: '' }).join(' ')).toContain(
      'entrada ou uma saída',
    )
  })

  it('apara a justificativa antes de medir: dez espaços valem zero', () => {
    expect(adjustmentBlockers({ ...valid, note: '          ' })).toContain(
      'Informe a justificativa do ajuste.',
    )
  })
})

describe('exportFiltersFrom', () => {
  it('leva os filtros da tela e nada da paginação', () => {
    expect(
      exportFiltersFrom({ period: '2026-06', direction: 'DEBIT', kind: 'MANUAL_ADJUSTMENT' }),
    ).toEqual({ period: '2026-06', direction: 'DEBIT', kind: 'MANUAL_ADJUSTMENT' })
  })

  it('um filtro ausente fica ausente', () => {
    expect(exportFiltersFrom({ period: '2026-06' })).toEqual({
      period: '2026-06',
      kind: undefined,
      direction: undefined,
    })
  })
})

describe('defaultAdjustmentDate', () => {
  const today = new Date(2026, 8, 28) // 28/09/2026

  it('no período corrente, é hoje', () => {
    expect(defaultAdjustmentDate('2026-09', today)).toBe('2026-09-28')
  })

  it('num período passado, é o último dia dele — para a linha aparecer na tabela em tela', () => {
    expect(defaultAdjustmentDate('2026-06', today)).toBe('2026-06-30')
    expect(defaultAdjustmentDate('2026-02', today)).toBe('2026-02-28')
    expect(defaultAdjustmentDate('2024-02', today)).toBe('2024-02-29')
  })

  it('num período FUTURO, cai em hoje — nunca numa data que ainda não existe', () => {
    expect(defaultAdjustmentDate('2026-12', today)).toBe('2026-09-28')
    expect(defaultAdjustmentDate('2027-01', today)).toBe('2026-09-28')
  })

  it('um período inválido cai em hoje, nunca em `abc-NaN`', () => {
    expect(defaultAdjustmentDate('abc', today)).toBe('2026-09-28')
    expect(defaultAdjustmentDate('2026-13', today)).toBe('2026-09-28')
    expect(defaultAdjustmentDate('', today)).toBe('2026-09-28')
  })
})

describe('occurredAtForAdjustment', () => {
  const today = new Date(2026, 8, 28) // 28/09/2026

  it('hoje fica omitido — a API assume o instante do lançamento', () => {
    expect(occurredAtForAdjustment('2026-09-28', today)).toBeUndefined()
  })

  it('outro dia qualquer é o fim do dia em BRT fixo, nunca o meio-dia UTC', () => {
    expect(occurredAtForAdjustment('2026-09-27', today)).toBe('2026-09-27T23:59:59.999-03:00')
    expect(occurredAtForAdjustment('2026-06-30', today)).toBe('2026-06-30T23:59:59.999-03:00')
  })
})
