/**
 * As operações que a Web faz contra a Voucher API.
 *
 * Existe porque o status HTTP sozinho não diz o suficiente para escrever uma
 * mensagem útil: um 404 em `voucher.get` é "não achamos esse voucher" e um 404
 * em `statement.get` é "esse extrato não existe". A rota carrega essa
 * diferença, e é ela que o dicionário usa como chave da camada 2.
 *
 * Vem do call site, não de parsing do path: um union type deixa o compilador
 * cobrar a cobertura do catálogo, enquanto casar `/statements/:id` com regex
 * quebraria em silêncio no dia em que a rota mudasse.
 *
 * Array primeiro, tipo derivado depois — o teste de exaustividade precisa
 * percorrer as operações em runtime.
 */
export const API_OPERATIONS = [
  // access
  'auth.login',
  'auth.refresh',
  'auth.logout',
  'auth.me',
  'auth.updateMe',
  'auth.updateMeAvatar',
  'auth.changePassword',
  'auth.passwordResetRequest',
  'auth.passwordResetConfirm',
  // validação do e-mail da própria conta (PP-247/PP-248)
  'auth.emailVerificationRequest',
  'auth.emailVerificationConfirm',
  'user.list',
  'user.get',
  'user.create',
  'user.update',
  'user.deactivate',
  'user.convert',
  'user.requirePasswordChange',
  'user.issueTemporaryPassword',
  'user.passwordGenerator',
  // concessões de permissão da conta (PP-288/PP-384/PP-385)
  'user.listGrants',
  'user.revokeGrant',
  // voucher
  'voucher.list',
  'voucher.get',
  'voucher.timeline',
  'voucher.notifications',
  'voucher.validations',
  'voucher.tse',
  'voucher.issue',
  'voucher.cancel',
  'voucher.sendEmail',
  'voucher.pdf',
  'voucher.export',
  // statement
  'statement.list',
  'statement.get',
  'statement.transition',
  'statement.attach',
  'statement.removeAttachment',
  'statement.batchTransition',
  'statement.export',
  // statement windows (janelas de fechamento, PP-138)
  'statementWindow.list',
  'statementWindow.update',
  'statementWindow.history',
  // account (conta do parceiro)
  'account.summary',
  'account.entries',
  'account.adjust',
  'account.export',
  // catálogo de permissões (PP-472/PP-473)
  'permission.list',
  'permission.categories',
  // catalog
  'benefit.list',
  'benefit.get',
  'benefit.update',
  // identity
  'beneficiary.list',
  'beneficiary.get',
  'beneficiary.update',
  'beneficiary.activeVouchers',
  'establishment.list',
  'establishment.get',
  'establishment.update',
  'establishment.facets',
  // equipe do estabelecimento (PP-646)
  'team.list',
  'team.get',
  'team.create',
  'team.update',
  'team.resetPassword',
  'team.temporaryPassword',
  // uploads
  'upload.presign',
  'upload.avatarPresign',
  /** O PUT direto no storage com a URL assinada — não passa pela API. */
  'upload.put',
  // configuração global de sincronização (superadmin Pagana)
  'syncConfig.get',
  'syncConfig.status',
  'syncConfig.saveDraft',
  'syncConfig.process',
  'syncConfig.options',
  // PP-345 — estrutura (empresas/unidades) e política de sincronização
  'company.list',
  'company.listUnits',
  'syncPolicy.status',
  'syncPolicy.writeCompany',
  'syncPolicy.writeUnit',
  // validação de vouchers no balcão (PP-555). `POST /validations`:
  // chamadas pela tela Validar: `read` (PP-611) e `consume` (PP-618).
  'validation.read',
  /** Baixa unitária e em lote: mesma rota, mesma operação. */
  'validation.consume',
  // caixa de notificações do usuário (PP-24/PP-89/PP-91)
  'notification.list',
  'notification.markRead',
  'notification.markAllRead',
  'notification.preferences',
  'notification.updatePreferences',
  // PP-107 — fila de pendências da árvore de estrutura
  'structure.pending',
  // observabilidade
  'dashboard.summary',
  // relatórios (PP-106 sobre PP-401/PP-402)
  'dashboard.series',
  'reports.usage',
  'reports.payouts',
  'reports.ranking',
  'reports.byBenefit',
  'reports.aging',
  'health.get',
  // auditoria e segurança (PP-108)
  'audit.list',
  'securityEvent.list',
  // exceções manuais (PP-108)
  'exception.list',
  'exception.get',
  'exception.adjudicate',
  // reenvio do TSE por chave (PP-344) — só superadmin Pagana; a Web é a única
  // cliente destas rotas.
  'syncOps.replayContext',
  'syncOps.replay',
  'syncOps.replayJob',
  // preferências de colunas por lista (PP-468)
  'listPreferences.getAll',
  'listPreferences.put',
  'listPreferences.delete',
] as const

export type ApiOperation = (typeof API_OPERATIONS)[number]
