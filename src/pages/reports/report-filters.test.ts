import { describe, expect, it } from 'vitest'
import {
  monthLabel,
  monthRange,
  monthsBack,
  parseReportFilters,
  TAB_SUPPORT,
} from './report-filters'

describe('parseReportFilters', () => {
  it('sem parâmetros: Visão geral, últimos 6 meses até o atual', () => {
    expect(parseReportFilters(new URLSearchParams(), '2026-10')).toEqual({
      tab: 'visao-geral',
      from: '2026-05',
      to: '2026-10',
      partner: undefined,
      group: undefined,
      order: undefined,
    })
  })

  it('lê aba, intervalo e parceiro; troca intervalo invertido; ignora aba e mês inválidos', () => {
    expect(
      parseReportFilters(
        new URLSearchParams('aba=ranking&de=2026-09&ate=2026-07&parceiro=e1'),
        '2026-10',
      ),
    ).toMatchObject({ tab: 'ranking', from: '2026-07', to: '2026-09', partner: 'e1' })
    expect(parseReportFilters(new URLSearchParams('aba=xpto&de=0202-01'), '2026-10')).toMatchObject(
      { tab: 'visao-geral', from: '2026-05', to: '2026-10' },
    )
  })
})

describe('meses', () => {
  it('monthsBack atravessa o ano', () => {
    expect(monthsBack('2026-02', 6)).toBe('2025-09')
  })
  it('monthRange inclusivo', () => {
    expect(monthRange('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
  })
  it('monthLabel abreviado em pt-BR', () => {
    expect(monthLabel('2026-07')).toBe('jul/2026')
  })
})

describe('textos das abas: "Cortesia" em toda a web (decisão do dono, 31/10)', () => {
  it('a nota de Uso fala em cortesias, não em quantitativas', () => {
    expect(TAB_SUPPORT.uso.note).toContain('sem as cortesias')
    expect(TAB_SUPPORT.uso.note).not.toMatch(/quantitativa/)
  })
})
