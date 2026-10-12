import { parseDocument } from './sync-config-state'
import type { SyncFilterDocument } from './types/sync-config.types'
import { createUserSessionStore } from './user-session-store'

/**
 * Uma edição local: o documento na tela e o rascunho do servidor sobre o
 * qual ela começou. A base é o que permite perceber, ao salvar, que outro
 * superadmin salvou no meio do caminho.
 */
export interface LocalEdit {
  document: SyncFilterDocument
  base: SyncFilterDocument
}

/**
 * A edição não salva sobrevive a sair da tela pelo menu (o app usa
 * `BrowserRouter`, que não bloqueia navegação interna) e volta ao reabri-la;
 * a base guardada faz o salvar recusar se o rascunho do servidor mudou
 * nesse meio-tempo.
 */
const localEditStore = createUserSessionStore<LocalEdit>('local-edit', (raw) => {
  const stored = raw as { document?: unknown; base?: unknown } | null
  const document = parseDocument(stored?.document)
  const base = parseDocument(stored?.base)
  return document && base ? { document, base } : null
})

export const loadLocalEdit = localEditStore.load
export const storeLocalEdit = localEditStore.store
