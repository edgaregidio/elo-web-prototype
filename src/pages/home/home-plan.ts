export type HomeBlockId = 'admin' | 'finance' | 'operations'

export type HomeWidgetId =
  | 'issued'
  | 'consumed'
  | 'usageRate'
  | 'payoutMonth'
  | 'activeEstablishments'
  | 'pendingPayment'
  | 'aging'
  | 'miniChart'
  | 'awaitingInvoice'
  | 'invoiceReceived'
  | 'statusQueue'
  | 'recentStatements'
  | 'recentBillings'
  | 'expiringVouchers'
  | 'latestVouchers'

export interface HomeBlockPlanInput {
  id: HomeBlockId
  widgets: { id: HomeWidgetId; allowed: boolean }[]
}

/**
 * Quem tem mais de um perfil vê os blocos somados, sem repetir (PP-106 AC1):
 * um widget aparece UMA vez, no primeiro bloco (Administrativo → Financeiro
 * → Operacional) que o tem e cuja permissão de leitura o usuário tem — a
 * mesma flag que a API exige da chamada dele, então nenhum widget chama uma
 * rota que daria 403 (T16.1f).
 */
export function planHome(blocks: HomeBlockPlanInput[]): Record<HomeBlockId, HomeWidgetId[]> {
  const seen = new Set<HomeWidgetId>()
  const plan: Record<HomeBlockId, HomeWidgetId[]> = { admin: [], finance: [], operations: [] }
  for (const block of blocks) {
    for (const widget of block.widgets) {
      if (!widget.allowed || seen.has(widget.id)) continue
      seen.add(widget.id)
      plan[block.id].push(widget.id)
    }
  }
  return plan
}
