import { formatCentsBRL, formatDate } from '../../lib/format'
import type {
  AccountDirection,
  AccountEntry,
  AccountEntryKind,
  AccountExportParams,
  AccountSummary,
} from './types/account.types'

/**
 * O tamanho da justificativa do ajuste.
 *
 * Repetido aqui, e a repetição é consciente: o limite de verdade é o do servidor
 * (`ACCOUNT_ADJUSTMENT_NOTE_INVALID`) e ele continua recusando um texto fora dele.
 * Esta cópia existe só para a tela IMPEDIR a confirmação antes, dizendo o porquê,
 * em vez de deixar o operador enviar e ler um 422. Se os dois divergirem, quem
 * manda é o servidor e o pior que acontece é a tela ser mais permissiva — nunca uma
 * escrita indevida.
 */
export const ADJUSTMENT_NOTE_MIN_LENGTH = 10
export const ADJUSTMENT_NOTE_MAX_LENGTH = 500

/**
 * O endereço da conta de um parceiro. Fica sob `/financeiro` com as outras telas do
 * Financeiro — e não sob `/partners`, cuja rota exige `canManageMasterData`, que o
 * Financeiro não necessariamente tem.
 */
export function accountPath(partnerId: string, period?: string): string {
  const base = `/financeiro/parceiros/${partnerId}/conta`
  return period ? `${base}?period=${period}` : base
}

/** `yyyy-mm` do mês de `reference`, em fuso local — o padrão da tela. */
export function currentMonth(reference: Date = new Date()): string {
  return `${reference.getFullYear()}-${String(reference.getMonth() + 1).padStart(2, '0')}`
}

/** `yyyy-mm-dd` de `reference`, em fuso local. */
export function localDateString(reference: Date): string {
  return `${currentMonth(reference)}-${String(reference.getDate()).padStart(2, '0')}`
}

/**
 * A data com que o formulário de ajuste abre: hoje, quando o período em tela é o
 * corrente, e o ÚLTIMO dia dele quando não é.
 *
 * O motivo é o critério "a linha aparece na tabela" do spec: um ajuste datado de
 * hoje, lançado enquanto se olha um mês passado, moveria o saldo e não apareceria
 * na tabela que o operador tem à frente, e ele concluiria que nada aconteceu.
 * `yyyy-mm-dd`, em fuso local.
 *
 * Um período FUTURO ou que não case com `yyyy-mm` (a URL não é validada antes de
 * chegar aqui) também cai em hoje — nunca num "último dia" que ainda não existe,
 * ou em `abc-NaN`.
 */
export function defaultAdjustmentDate(period: string, today: Date = new Date()): string {
  const isValidPeriod = /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
  if (!isValidPeriod || period >= currentMonth(today)) return localDateString(today)

  const [year, month] = period.split('-').map(Number)
  const lastDay = new Date(year, month, 0).getDate() // dia 0 do mês seguinte
  return `${period}-${String(lastDay).padStart(2, '0')}`
}

/**
 * O `occurredAt` do ajuste manual, a partir da data escolhida no formulário.
 *
 * Hoje fica OMITIDO: o contrato diz que, sem o campo, a API assume o instante do
 * lançamento — e é esse instante, não meio-dia de fuso nenhum, que ordena o
 * ajuste certo entre os consumos do próprio dia (ver `AccountAdjustmentDialog`).
 * Um `occurredAt` fixo de hoje podia cair no FUTURO (lançado de manhã, 12:00Z já
 * é tarde em Brasília) ou ordenar o ajuste antes de consumos que já tinham
 * acontecido.
 *
 * Para os outros dias, o fim do dia em BRT fixo (`-03:00` — o Brasil não observa
 * horário de verão desde 2019, então não há ambiguidade de DST aqui nem
 * dependência do fuso de quem roda o processo).
 */
export function occurredAtForAdjustment(
  date: string,
  today: Date = new Date(),
): string | undefined {
  if (date === localDateString(today)) return undefined
  return `${date}T23:59:59.999-03:00`
}

export const KIND_LABELS: Record<AccountEntryKind, string> = {
  VOUCHER_CONSUMED: 'Consumo de voucher',
  VOUCHER_CONSUMPTION_REVERSED: 'Estorno de consumo',
  EXCEPTION_SETTLED: 'Exceção aprovada',
  EXCEPTION_CORRECTION: 'Correção de exceção',
  STATEMENT_PAID: 'Pagamento de extrato',
  MANUAL_ADJUSTMENT: 'Ajuste manual',
}

export const DIRECTION_LABELS: Record<AccountDirection, string> = {
  CREDIT: 'Entrada',
  DEBIT: 'Saída',
}

/**
 * A linha da conta em uma frase, pela ORIGEM dela: o voucher com código,
 * beneficiário e benefício, a exceção, o extrato quitado (com a empresa
 * faturada, quando o fechamento a congelou) ou a justificativa do ajuste.
 *
 * Quando a referência não resolve (a API devolve o id sem `code`), cai para o
 * tipo sozinho em vez de inventar um código — a linha continua legível e o valor,
 * que está nela, intacto.
 */
export function describeEntry(entry: AccountEntry): string {
  const label = KIND_LABELS[entry.kind]
  let detail: string | null = null

  switch (entry.kind) {
    case 'VOUCHER_CONSUMED':
    case 'VOUCHER_CONSUMPTION_REVERSED': {
      const voucher = entry.voucher
      if (voucher) {
        const parts = [voucher.beneficiaryName, voucher.benefitName].filter(Boolean)
        if (voucher.code) {
          detail = parts.length ? `${voucher.code} · ${parts.join(' · ')}` : voucher.code
        } else if (parts.length) {
          // Sem `canConsumeByCode` a API omite o código (PP-593): o lançamento
          // se identifica por casal, benefício e data da validação.
          detail = [...parts, formatDate(entry.occurredAt)].join(' · ')
        }
      }
      break
    }
    case 'EXCEPTION_SETTLED':
    case 'EXCEPTION_CORRECTION':
      detail = entry.exception?.protocolCode ? `protocolo ${entry.exception.protocolCode}` : null
      break
    case 'STATEMENT_PAID': {
      const statement = entry.statement
      if (statement) {
        const parts = [`período ${statement.period}`, statement.billedCompanyName].filter(Boolean)
        detail = parts.join(' · ')
      }
      break
    }
    case 'MANUAL_ADJUSTMENT':
      detail = entry.note
      break
  }

  return detail ? `${label} — ${detail}` : label
}

/**
 * O valor da linha COM o sinal: entrada com `+`, saída com `-`. O número da API é
 * sempre `>= 0` — o sinal é a direção —, e é aqui que ele vira o que o operador lê.
 * Uma linha quantitativa não tem valor.
 */
export function formatEntryAmount(entry: AccountEntry): string | null {
  if (entry.quantitative) return null
  return entry.direction === 'CREDIT'
    ? `+${formatCentsBRL(entry.amountCents)}`
    : formatCentsBRL(-entry.amountCents)
}

export interface BalanceReading {
  /** O que o número significa. */
  label: string
  /** O valor SEM sinal — o sinal já está no rótulo. */
  value: string
  /** Verdadeiro quando o saldo é crédito da GAV com o parceiro. */
  isCredit: boolean
}

/**
 * Um saldo rotulado pelo que significa (spec: "o saldo é o que o parceiro tem a
 * receber; negativo é crédito da GAV, não um número negativo a receber").
 *
 * A conta é o passivo da GAV: positivo é "a receber pelo parceiro". Negativo é o
 * contrário — a GAV pagou a mais —, e mostrá-lo como "a receber: -R$ 50,00" faria o
 * Financeiro ler uma dívida onde há um crédito.
 */
export function readBalance(cents: number, name = 'A receber pelo parceiro'): BalanceReading {
  if (cents < 0) {
    return {
      label: 'Crédito da GAV com o parceiro',
      value: formatCentsBRL(Math.abs(cents)),
      isCredit: true,
    }
  }
  return { label: name, value: formatCentsBRL(cents), isCredit: false }
}

/**
 * Os valores agregados existem nesta resposta?
 *
 * Decidido pela AUSÊNCIA da chave, nunca por um valor padrão — ver
 * `account.types.ts`. A resposta de quem não tem permissão monetária traz as
 * contagens e nenhuma destas chaves.
 *
 * Olha também `creditsCents`, e não só o saldo atual: a central recortada
 * (`scoped`, PP-831) tem permissão monetária e recebe as somas do período, mas
 * NENHUM saldo. Decidir só por `currentBalanceCents` escondia dela o valor das
 * linhas, que ela pode ver.
 */
export function hasAccountValues(summary: AccountSummary | undefined): boolean {
  return (
    typeof summary?.currentBalanceCents === 'number' || typeof summary?.creditsCents === 'number'
  )
}

/**
 * A resposta é a da central recortada por empresa/sala (PP-831)? Só `true`
 * explícito conta: ausente (API anterior) ou `false` é a conta inteira.
 */
export function isScopedAccount(summary: AccountSummary | undefined): boolean {
  return summary?.scoped === true
}

/**
 * Converte o que o operador digitou em reais para centavos inteiros, ou `null`
 * quando não é um valor. Aceita `150`, `150,5`, `1.500,50` e `R$ 10,00`.
 *
 * Trabalha sobre a STRING e não sobre `parseFloat`: `0,1 + 0,2` é o exemplo
 * clássico de por que dinheiro não passa por ponto flutuante, e um valor digitado
 * como `19,90` virar `1989` por arredondamento seria um ajuste errado em centavos.
 */
export function parseReaisToCents(input: string): number | null {
  const cleaned = input.replace(/R\$/gi, '').replace(/\s/g, '')
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(cleaned)) return null
  const [whole, fraction = ''] = cleaned.replace(/\./g, '').split(',')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

export interface AdjustmentDraft {
  direction: AccountDirection | ''
  /** O que foi digitado, em reais. */
  amount: string
  note: string
}

/**
 * Por que a confirmação do ajuste está impedida — uma frase por motivo, na ordem em
 * que o formulário os pede. Vazio quando pode confirmar.
 *
 * As frases existem no DOM (a tela as liga ao botão por `aria-describedby`) porque
 * um botão desabilitado não recebe foco nem hover em leitor de tela, e "desabilitado
 * sem explicação" é o que faz alguém concluir que a tela está quebrada.
 */
export function adjustmentBlockers(draft: AdjustmentDraft): string[] {
  const reasons: string[] = []
  if (!draft.direction) reasons.push('Escolha se é uma entrada ou uma saída.')

  const cents = parseReaisToCents(draft.amount)
  if (!draft.amount.trim()) reasons.push('Informe o valor do ajuste.')
  else if (cents === null) reasons.push('O valor não é válido. Use o formato 150,00.')
  else if (cents <= 0) reasons.push('O valor deve ser maior que zero.')

  const noteLength = draft.note.trim().length
  if (noteLength === 0) reasons.push('Informe a justificativa do ajuste.')
  else if (noteLength < ADJUSTMENT_NOTE_MIN_LENGTH)
    reasons.push(`A justificativa precisa de pelo menos ${ADJUSTMENT_NOTE_MIN_LENGTH} caracteres.`)
  else if (noteLength > ADJUSTMENT_NOTE_MAX_LENGTH)
    reasons.push(`A justificativa passa de ${ADJUSTMENT_NOTE_MAX_LENGTH} caracteres.`)

  return reasons
}

/**
 * O recorte que a TELA aplicou, no formato que o export repassa: os mesmos filtros
 * da listagem, sem paginação. O arquivo cobre o recorte inteiro.
 */
export function exportFiltersFrom(filters: Record<string, string>): AccountExportParams {
  return {
    period: filters.period,
    kind: filters.kind as AccountEntryKind | undefined,
    direction: filters.direction as AccountDirection | undefined,
  }
}
