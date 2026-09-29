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
 * filtra de verdade — em Vouchers (`period`), Relatórios (`from`/`to`) e no
 * resumo Administrativo do Início (`from`/`to`, mês atual por padrão; decisão
 * do dono, PP-98 PR3 I3). A PP-105 acrescenta aqui empresa e sala por tela.
 * `exact` casa só o caminho em si — sem ele, `/` casaria todas as telas.
 */
const SUPPORT_BY_ROUTE: { path: string; support: ContextSupport; exact?: boolean }[] = [
  { path: '/', support: RELATORIOS_PERIOD, exact: true },
  { path: '/vouchers', support: PERIOD_ONLY },
  { path: '/relatorios', support: RELATORIOS_PERIOD },
]

export function contextSupportFor(pathname: string): ContextSupport {
  const match = SUPPORT_BY_ROUTE.find(
    ({ path, exact }) => pathname === path || (!exact && pathname.startsWith(`${path}/`)),
  )
  return match ? match.support : NOTHING
}
