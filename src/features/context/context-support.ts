/** O que a tela atual sabe filtrar — o cabeçalho habilita só esses seletores. */
export interface ContextSupport {
  company: boolean
  unit: boolean
  period: boolean
  /**
   * Sem `?periodo=`, a tela ainda assim mostra dados de um mês (o atual) —
   * hoje só Relatórios. O campo de período reflete esse padrão no valor
   * exibido (sem escrevê-lo na URL), para não parecer "sem filtro" enquanto
   * o resumo é de um mês bem definido.
   */
  periodDefaultsToCurrentMonth: boolean
}

const NOTHING: ContextSupport = {
  company: false,
  unit: false,
  period: false,
  periodDefaultsToCurrentMonth: false,
}
const PERIOD_ONLY: ContextSupport = {
  company: false,
  unit: false,
  period: true,
  periodDefaultsToCurrentMonth: false,
}
const RELATORIOS_PERIOD: ContextSupport = {
  company: false,
  unit: false,
  period: true,
  periodDefaultsToCurrentMonth: true,
}

/**
 * Nenhuma API aceita empresa ou sala até a PP-105, então hoje só o período
 * filtra de verdade — e só em Vouchers (`period`) e Relatórios (`from`/`to`).
 * A PP-105 acrescenta aqui empresa e sala por tela.
 */
const SUPPORT_BY_ROUTE: { path: string; support: ContextSupport }[] = [
  { path: '/vouchers', support: PERIOD_ONLY },
  { path: '/relatorios', support: RELATORIOS_PERIOD },
]

export function contextSupportFor(pathname: string): ContextSupport {
  const match = SUPPORT_BY_ROUTE.find(
    ({ path }) => pathname === path || pathname.startsWith(`${path}/`),
  )
  return match ? match.support : NOTHING
}
