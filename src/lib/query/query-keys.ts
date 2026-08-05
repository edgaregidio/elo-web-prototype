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
    list: () => [...queryKeys.establishments.all, 'list'] as const,
    detail: (id: string) => [...queryKeys.establishments.all, 'detail', id] as const,
  },
  users: {
    all: ['users'] as const,
    list: () => [...queryKeys.users.all, 'list'] as const,
    detail: (id: string) => [...queryKeys.users.all, 'detail', id] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: () => [...queryKeys.roles.all, 'list'] as const,
  },
  vouchers: {
    all: ['vouchers'] as const,
    list: () => [...queryKeys.vouchers.all, 'list'] as const,
    detail: (idOrCode: string) => [...queryKeys.vouchers.all, 'detail', idOrCode] as const,
  },
  beneficiaries: {
    all: ['beneficiaries'] as const,
    list: () => [...queryKeys.beneficiaries.all, 'list'] as const,
    detail: (id: string) => [...queryKeys.beneficiaries.all, 'detail', id] as const,
  },
  benefits: {
    all: ['benefits'] as const,
    list: () => [...queryKeys.benefits.all, 'list'] as const,
    detail: (id: string) => [...queryKeys.benefits.all, 'detail', id] as const,
  },
  statements: {
    all: ['statements'] as const,
    list: (params?: { establishment?: string; period?: string; status?: string }) =>
      [...queryKeys.statements.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.statements.all, 'detail', id] as const,
  },
} as const
