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
    /** Prefixo de TODAS as listas de usuários (com qualquer filtro). */
    lists: () => [...queryKeys.users.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.users.lists(), params] as const,
    detail: (id: string) => [...queryKeys.users.all, 'detail', id] as const,
    /**
     * Só o rótulo (nome ou login) de um usuário, para exibir autores (PP-46).
     * Chave própria: o `User` completo de `detail` é a base do PATCH da
     * página de edição e não pode ser semeado por quem só quer o nome.
     */
    // Fora de `users.all`: invalidar os usuários não refaz os rótulos de autor.
    label: (id: string) => ['userLabels', id] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: () => [...queryKeys.roles.all, 'list'] as const,
  },
  grantRequests: {
    all: ['grant-requests'] as const,
    list: (status?: string) => [...queryKeys.grantRequests.all, 'list', status ?? 'all'] as const,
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
    timeline: (id: string) => [...queryKeys.vouchers.all, 'timeline', id] as const,
    notifications: (id: string) => [...queryKeys.vouchers.all, 'notifications', id] as const,
    validations: (id: string) => [...queryKeys.vouchers.all, 'validations', id] as const,
    tse: (id: string) => [...queryKeys.vouchers.all, 'tse', id] as const,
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
    list: (params?: { establishment?: string; period?: string; status?: string }) =>
      [...queryKeys.statements.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.statements.all, 'detail', id] as const,
  },
  audit: {
    all: ['audit'] as const,
    forEntity: (entity: string, entityId: string) =>
      [...queryKeys.audit.all, entity, entityId] as const,
    /** Só as entradas de senha de um usuário (PP-46) — invalidada pelo prefixo `forEntity`. */
    passwordTrail: (userId: string) =>
      [...queryKeys.audit.forEntity('User', userId), 'password-trail'] as const,
  },
  // A conta do parceiro (PP-141). `all` é por parceiro: lançar um ajuste invalida o
  // resumo E a listagem dele numa chamada só, e nenhuma outra conta.
  account: {
    all: (establishmentId: string) => ['account', establishmentId] as const,
    summary: (establishmentId: string, period?: string) =>
      [...queryKeys.account.all(establishmentId), 'summary', period] as const,
    entries: (establishmentId: string, params?: Record<string, unknown>) =>
      [...queryKeys.account.all(establishmentId), 'entries', params] as const,
  },
} as const
