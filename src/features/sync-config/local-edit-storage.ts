import { parseDocument } from './sync-config-state'
import type { SyncFilterDocument } from './types/sync-config.types'

/**
 * Uma edição local: o documento na tela e o rascunho do servidor sobre o
 * qual ela começou. A base é o que permite perceber, ao salvar, que outro
 * superadmin salvou no meio do caminho.
 */
export interface LocalEdit {
  document: SyncFilterDocument
  base: SyncFilterDocument
}

/** Por usuário: outro superadmin que entre na mesma aba não herda a edição. */
function storageKey(userId: string): string {
  return `pagana:sync-config:local-edit:${userId}`
}

/**
 * A edição não salva sobrevive a sair da tela pelo menu (o app usa
 * `BrowserRouter`, que não bloqueia navegação interna) e volta ao reabri-la.
 * `sessionStorage`: some ao fechar a aba, e a base guardada faz o salvar
 * recusar se o rascunho do servidor mudou nesse meio-tempo. Qualquer falha
 * de armazenamento (aba privada, cota) só desliga a conveniência.
 */
export function loadLocalEdit(userId: string): LocalEdit | null {
  try {
    const raw = sessionStorage.getItem(storageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { document?: unknown; base?: unknown }
    // Guardado corrompido ou de outra versão da tela: descarta, nunca completa.
    const document = parseDocument(parsed?.document)
    const base = parseDocument(parsed?.base)
    return document && base ? { document, base } : null
  } catch {
    return null
  }
}

export function storeLocalEdit(userId: string, edit: LocalEdit | null): void {
  try {
    if (edit) sessionStorage.setItem(storageKey(userId), JSON.stringify(edit))
    else sessionStorage.removeItem(storageKey(userId))
  } catch {
    // Sem armazenamento, a edição só não sobrevive à navegação.
  }
}
