import type { PermissionRequirement } from '../auth/permissions/permission-requirement'

/**
 * Quem vê o resumo do mês do Início (bloco Administrativo + resumo): a única
 * parte do Início que aplica o período. Fonte única para o `Home`/`AdminBlock`
 * e para o suporte a período em "/", para os dois nunca divergirem.
 */
export const HOME_MONTHLY_SUMMARY_REQUIREMENT: PermissionRequirement = {
  all: ['canManageUsers', 'canViewMonthlyHistory'],
}

/**
 * Quem tem no Início um número que segue o contexto (PP-106): o resumo do mês
 * (Administrativo/Financeiro, `canViewMonthlyHistory`) ou as contagens de
 * vouchers da sala (Operacional, `canIssueVouchers` + `canReadQrCodeAndCode`).
 */
export const HOME_CONTEXT_REQUIREMENT: PermissionRequirement = {
  anyOf: [
    HOME_MONTHLY_SUMMARY_REQUIREMENT,
    { all: ['canReviewStatements', 'canViewMonthlyHistory'] },
    { all: ['canIssueVouchers', 'canReadQrCodeAndCode'] },
  ],
}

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
/**
 * A fila financeira (PP-428) filtra por empresa de verdade — `GET /statements`
 * aceita `?company=` desde a PP-428 parte A. Sem período aqui: a tela já tem
 * seu próprio filtro de competência (`useListState`), e mostrar os dois
 * selecionores de período (cabeçalho + tela) confundiria qual deles vale.
 */
const COMPANY_ONLY: ContextSupport = {
  company: true,
  unit: false,
  period: false,
  periodDefaultsToCurrentMonth: false,
}
/**
 * Relatórios (PP-106): empresa e sala do cabeçalho; o período é da própria
 * página (`?de=&ate=`, um intervalo) — dois seletores de período confundiriam.
 */
const REPORTS: ContextSupport = {
  company: true,
  unit: true,
  period: false,
  periodDefaultsToCurrentMonth: false,
}
/**
 * O Início (PP-106 AC1): os números dos blocos seguem empresa, sala e período.
 */
const HOME: ContextSupport = {
  company: true,
  unit: true,
  period: true,
  periodDefaultsToCurrentMonth: true,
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
 * `requires`: o suporte só vale para quem vê a parte da tela que o aplica —
 * no Início, só o resumo do mês lê o período; para os demais perfis o campo
 * mudaria a URL sem mudar nada na tela.
 */
const SUPPORT_BY_ROUTE: {
  path?: string
  /** Pra rotas que um prefixo casaria demais (ver `/parceiros/:id` abaixo). */
  pattern?: RegExp
  support: ContextSupport
  exact?: boolean
  requires?: PermissionRequirement
}[] = [
  {
    path: '/',
    support: HOME,
    exact: true,
    requires: HOME_CONTEXT_REQUIREMENT,
  },
  { path: '/vouchers', support: PERIOD_ONLY },
  { path: '/relatorios', support: REPORTS },
  // A Visão geral do parceiro (`/parceiros/:id`, a aba índice — PP-102) lê
  // `?periodo=` para os KPIs do período (Repasse, Pendentes de pagamento,
  // Uso/exceções); sem suporte aqui, o `PeriodSelector` some e o período
  // fica sempre no mês corrente, sem rótulo nenhum dizendo qual mês é. Um
  // `path`/prefixo casaria demais: a lista `/parceiros` e as OUTRAS abas
  // (`/financeiro`, `/beneficios`, `/usuarios`, `/configuracoes`) não leem
  // período nenhum — mostrar o seletor nelas violaria a regra acima ("na
  // dúvida, não mostrar um filtro que não filtra"). O padrão casa só
  // `/parceiros/<id>`, sem segmento depois.
  { pattern: /^\/parceiros\/[^/]+\/?$/, support: RELATORIOS_PERIOD },
  {
    path: '/financeiro',
    support: COMPANY_ONLY,
    exact: true,
    requires: 'canReviewStatements',
  },
]

/**
 * `can` (de `usePermission`) decide as rotas com `requires`; sem ele, essas
 * rotas não suportam nada — na dúvida, não mostrar um filtro que não filtra.
 */
export function contextSupportFor(
  pathname: string,
  can?: (requirement: PermissionRequirement) => boolean,
): ContextSupport {
  const match = SUPPORT_BY_ROUTE.find(({ path, pattern, exact }) =>
    pattern
      ? pattern.test(pathname)
      : pathname === path || (!exact && pathname.startsWith(`${path}/`)),
  )
  if (!match) return NOTHING
  if (match.requires && !can?.(match.requires)) return NOTHING
  return match.support
}
