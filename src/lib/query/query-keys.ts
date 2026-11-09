export const queryKeys = {
  health: {
    all: ['health'] as const,
    readiness: () => [...queryKeys.health.all, 'readiness'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    // O resumo do mês do Início: `from` e `to` são o mesmo período, e
    // `scope` leva empresa/salas do contexto (PP-106).
    summary: (period?: string, scope?: Record<string, unknown>) =>
      [...queryKeys.dashboard.all, 'summary', { period, ...scope }] as const,
    /** Intervalo de resumo (Relatórios: mapa id→nome dos parceiros). */
    summaryRange: (params: Record<string, unknown>) =>
      [...queryKeys.dashboard.all, 'summary-range', params] as const,
    series: (params: Record<string, unknown>) =>
      [...queryKeys.dashboard.all, 'series', params] as const,
  },
  reports: {
    all: ['reports'] as const,
    /** `report` é a rota (`usage`, `payouts`...); `params`, todo filtro mandado. */
    detail: (report: string, params: Record<string, unknown>) =>
      [...queryKeys.reports.all, report, params] as const,
  },
  establishments: {
    all: ['establishments'] as const,
    /** Prefixo de TODAS as listas de parceiros (qualquer filtro) — invalide por aqui, nunca por `list()` sem params (PP-245: `undefined` não casa com o objeto real em cache). */
    lists: () => [...queryKeys.establishments.all, 'list'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.establishments.lists(), params] as const,
    detail: (id: string) => [...queryKeys.establishments.all, 'detail', id] as const,
  },
  users: {
    all: ['users'] as const,
    /** Prefixo de TODAS as listas de usuários (com qualquer filtro). */
    lists: () => [...queryKeys.users.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.users.lists(), params] as const,
    detail: (id: string) => [...queryKeys.users.all, 'detail', id] as const,
    /** Concessões de permissão de UM usuário — painel compartilhado (PP-287). */
    grants: (id: string) => [...queryKeys.users.all, 'grants', id] as const,
    /**
     * Só o rótulo (nome, e-mail ou login) de um usuário, para exibir autores (PP-46).
     * Chave própria: o `User` completo de `detail` é a base do PATCH da
     * página de edição e não pode ser semeado por quem só quer o nome.
     */
    // Fora de `users.all`: invalidar os usuários não refaz os rótulos de autor.
    label: (id: string) => ['userLabels', id] as const,
  },
  profiles: {
    all: ['profiles'] as const,
    list: () => [...queryKeys.profiles.all, 'list'] as const,
    detail: (id: string) => [...queryKeys.profiles.all, 'detail', id] as const,
  },
  grantRequests: {
    all: ['grant-requests'] as const,
    list: (status?: string) => [...queryKeys.grantRequests.all, 'list', status ?? 'all'] as const,
  },
  permissions: {
    all: ['permissions'] as const,
    list: () => [...queryKeys.permissions.all, 'list'] as const,
    categories: () => [...queryKeys.permissions.all, 'categories'] as const,
  },
  vouchers: {
    all: ['vouchers'] as const,
    /** Prefixo de TODAS as listas de vouchers (qualquer filtro) — ver PP-245. */
    lists: () => [...queryKeys.vouchers.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.vouchers.lists(), params] as const,
    // Consumidos do parceiro (com `totals` opcional, PP-58): chave própria
    // para não colidir com a lista comum de vouchers.
    totals: (params?: Record<string, unknown>) =>
      [...queryKeys.vouchers.all, 'totals', params] as const,
    detail: (idOrCode: string) => [...queryKeys.vouchers.all, 'detail', idOrCode] as const,
    timeline: (id: string) => [...queryKeys.vouchers.all, 'timeline', id] as const,
    notifications: (id: string) => [...queryKeys.vouchers.all, 'notifications', id] as const,
    validations: (id: string) => [...queryKeys.vouchers.all, 'validations', id] as const,
    tse: (id: string) => [...queryKeys.vouchers.all, 'tse', id] as const,
  },
  beneficiaries: {
    all: ['beneficiaries'] as const,
    /** Prefixo de TODAS as listas de beneficiários (qualquer filtro) — ver PP-245. */
    lists: () => [...queryKeys.beneficiaries.all, 'list'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.beneficiaries.lists(), params] as const,
    detail: (id: string) => [...queryKeys.beneficiaries.all, 'detail', id] as const,
    /** PP-144: vouchers ativos do beneficiário, para a tela de emissão decidir trocar/somar. */
    activeVouchers: (id: string) =>
      [...queryKeys.beneficiaries.all, 'active-vouchers', id] as const,
  },
  benefits: {
    all: ['benefits'] as const,
    /** Prefixo de TODAS as listas de benefícios (qualquer filtro) — ver PP-245. */
    lists: () => [...queryKeys.benefits.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.benefits.lists(), params] as const,
    detail: (id: string) => [...queryKeys.benefits.all, 'detail', id] as const,
  },
  companies: {
    all: ['companies'] as const,
    /** Prefixo de TODAS as listas de empresas (qualquer filtro) — ver PP-245. */
    lists: () => [...queryKeys.companies.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.companies.lists(), params] as const,
    units: (companyId: string, params?: Record<string, unknown>) =>
      [...queryKeys.companies.all, 'units', companyId, params] as const,
  },
  // Equipe do estabelecimento (PP-646): lista e detalhe de operadores.
  team: {
    all: ['team'] as const,
    lists: () => [...queryKeys.team.all, 'list'] as const,
    list: (params?: Record<string, unknown>) => [...queryKeys.team.lists(), params] as const,
    detail: (userId: string) => [...queryKeys.team.all, 'detail', userId] as const,
  },
  structure: {
    all: ['structure'] as const,
    pending: (params?: Record<string, unknown>) =>
      [...queryKeys.structure.all, 'pending', params] as const,
  },
  statements: {
    all: ['statements'] as const,
    /** Prefixo de TODAS as listas de extratos (qualquer filtro) — ver PP-245. */
    lists: () => [...queryKeys.statements.all, 'list'] as const,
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
    }) => [...queryKeys.statements.lists(), params] as const,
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
  // PP-68 — janelas de fechamento dos parceiros (`/statement-windows`).
  statementWindows: {
    all: ['statement-windows'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.statementWindows.all, 'list', params] as const,
    history: (establishmentId: string) =>
      [...queryKeys.statementWindows.all, 'history', establishmentId] as const,
  },
  // PP-345 — o status do push da política (`GET /sync-policy/status`).
  syncPolicy: {
    all: ['sync-policy'] as const,
    status: () => [...queryKeys.syncPolicy.all, 'status'] as const,
    /** A versão que a tela acompanha depois de salvar (ver `use-sync-policy-status`). */
    watch: () => [...queryKeys.syncPolicy.all, 'watch'] as const,
  },
  syncConfig: {
    all: ['sync-config'] as const,
    detail: () => [...queryKeys.syncConfig.all, 'detail'] as const,
    /** A leitura ao vivo do gav-tse (`GET /sync-config/status`). */
    status: () => [...queryKeys.syncConfig.all, 'status'] as const,
    /** A busca dos nomes de um conjunto de ids (ver `useOptionNames`). */
    names: (dimension: string, ids: readonly string[], partner?: string) =>
      [...queryKeys.syncConfig.all, 'names', dimension, { ids, partner }] as const,
    /** Desde quando a aba vê o push pendente atual, por usuário (ver `pending-watch-storage`). */
    pendingWatch: (userId: string) =>
      [...queryKeys.syncConfig.all, 'pending-watch', userId] as const,
    /** id → nome de uma dimensão, gravado por quem o descobriu (ver `useOptionNames`). */
    nameMap: (dimension: string, partner?: string) =>
      [...queryKeys.syncConfig.all, 'name-map', dimension, partner ?? ''] as const,
    /** Tentativas sem resposta conclusiva por id (ritmo e limite da busca de nomes). */
    nameAttempts: (dimension: string, partner?: string) =>
      [...queryKeys.syncConfig.all, 'name-attempts', dimension, partner ?? ''] as const,
  },
  audit: {
    all: ['audit'] as const,
    forEntity: (entity: string, entityId: string) =>
      [...queryKeys.audit.all, entity, entityId] as const,
    /** Só as entradas de senha de um usuário (PP-46) — invalidada pelo prefixo `forEntity`. */
    passwordTrail: (userId: string) =>
      [...queryKeys.audit.forEntity('User', userId), 'password-trail'] as const,
    /** A aba Trilha de `/auditoria` (PP-108): filtros livres, não por objeto. */
    list: (params?: Record<string, unknown>) => [...queryKeys.audit.all, 'list', params] as const,
  },
  securityEvents: {
    all: ['security-events'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.securityEvents.all, 'list', params] as const,
  },
  exceptions: {
    all: ['exceptions'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.exceptions.all, 'list', params] as const,
    detail: (id: string) => [...queryKeys.exceptions.all, 'detail', id] as const,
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
  // Caixa de notificações do usuário (PP-91). `all` cobre lista, contador e
  // preferências; marcar lida relê só `list` e `unread` (as preferências não
  // dependem do lido).
  notifications: {
    all: ['notifications'] as const,
    list: (params?: Record<string, unknown>) =>
      [...queryKeys.notifications.all, 'list', params] as const,
    /** O contador do sino (`unread=true&limit=1`), com poll próprio. */
    unread: () => [...queryKeys.notifications.all, 'unread'] as const,
    preferences: () => [...queryKeys.notifications.all, 'preferences'] as const,
  },
  // Reenvio do TSE por chave (PP-344).
  syncOps: {
    all: ['syncOps'] as const,
    replayContext: () => [...queryKeys.syncOps.all, 'replay', 'context'] as const,
    replayJob: (jobId: string) => [...queryKeys.syncOps.all, 'replay', 'job', jobId] as const,
  },
  // Preferências de coluna por lista (PP-468) — um único registro com todas
  // as listas, chaveado por `ListId` dentro do valor (ver
  // `useListPreferences`), não uma query por lista.
  listPreferences: {
    all: ['list-preferences'] as const,
  },
} as const
