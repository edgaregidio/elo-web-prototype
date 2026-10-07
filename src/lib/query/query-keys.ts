export const queryKeys = {
  health: {
    all: ['health'] as const,
    readiness: () => [...queryKeys.health.all, 'readiness'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    // Um mês só: o backend (`DashboardQueryDto`) não aceita intervalo, `from`
    // e `to` são sempre o mesmo valor (ver Dashboard.tsx). `selection` saiu
    // — existia só para o intervalo que o cabeçalho de contexto (PP-98)
    // substituiu por um único período.
    summary: (period?: string) => [...queryKeys.dashboard.all, 'summary', { period }] as const,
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
    list: (params?: { establishment?: string; period?: string; status?: string; limit?: number }) =>
      [...queryKeys.statements.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.statements.all, 'detail', id] as const,
  },
} as const
