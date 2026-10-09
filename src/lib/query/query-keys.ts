export const queryKeys = {
  health: {
    all: ['health'] as const,
    readiness: () => [...queryKeys.health.all, 'readiness'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    summary: (from?: string, to?: string, selection?: string) =>
      [...queryKeys.dashboard.all, 'summary', { from, to, selection }] as const,
  },
  establishments: {
    all: ['establishments'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.establishments.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.establishments.all, 'detail', id] as const,
  },
  users: {
    all: ['users'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.users.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.users.all, 'detail', id] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: () => [...queryKeys.roles.all, 'list'] as const,
  },
  permissions: {
    all: ['permissions'] as const,
    list: () => [...queryKeys.permissions.all, 'list'] as const,
  },
  vouchers: {
    all: ['vouchers'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.vouchers.all, 'list', params] as const,
    // Consumidos do parceiro (com `totals` opcional, PP-58): chave própria
    // para não colidir com a lista comum de vouchers.
    totals: (params?: Record<string, unknown>) =>
      [...queryKeys.vouchers.all, 'totals', params] as const,
    detail: (idOrCode: string) => [...queryKeys.vouchers.all, 'detail', idOrCode] as const,
  },
  beneficiaries: {
    all: ['beneficiaries'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.beneficiaries.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.beneficiaries.all, 'detail', id] as const,
  },
  benefits: {
    all: ['benefits'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.benefits.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.benefits.all, 'detail', id] as const,
  },
  companies: {
    all: ['companies'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.companies.all, 'list', params] as const,
    units: (companyId: string, params?: Record<string, unknown>) =>
      [...queryKeys.companies.all, 'units', companyId, params] as const,
  },
  statements: {
    all: ['statements'] as const,
    // Todo filtro entra na chave (intervalo, status como lista, offset...):
    // consultas com filtros diferentes nunca compartilham cache.
    list: (params?: {
      establishment?: string
      period?: string
      periodFrom?: string
      periodTo?: string
      status?: string | string[]
      limit?: number
      offset?: number
      [extra: string]: unknown
    }) => [...queryKeys.statements.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.statements.all, 'detail', id] as const,
    /**
     * TODOS os extratos de um estabelecimento sob um filtro (`scope`),
     * paginados e agregados no cliente (`fetchAllStatements`) — guarda
     * `{ items, total }` de TODAS as páginas, não o `PageResult` de uma
     * página só que `list()` guarda. `scope` distingue agregados diferentes
     * do mesmo estabelecimento (ex.: "todos" vs "não pagos") — sem isso dois
     * filtros diferentes compartilhariam a mesma chave e o mesmo cache.
     * Chave própria pra não compartilhar formato com `list({ establishment
     * })`, mas ainda sob `statements.all` para a invalidação.
     */
    allForEstablishment: (id: string, scope: string) =>
      [...queryKeys.statements.all, 'all-for-establishment', id, scope] as const,
  },
} as const
