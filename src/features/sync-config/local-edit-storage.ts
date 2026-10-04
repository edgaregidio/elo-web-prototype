import { coerceDocument } from './sync-config-state'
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

const STORAGE_KEY = 'pagana:sync-config:local-edit'

/**
 * A edição não salva sobrevive a sair da tela pelo menu (o app usa
 * `BrowserRouter`, que não bloqueia navegação interna) e volta ao reabri-la.
 * `sessionStorage`: some ao fechar a aba, e a base guardada faz o salvar
 * recusar se o rascunho do servidor mudou nesse meio-tempo. Qualquer falha
 * de armazenamento (aba privada, cota) só desliga a conveniência.
 */
export function loadLocalEdit(): LocalEdit | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { document?: unknown; base?: unknown }
    if (!parsed?.document || !parsed.base) return null
    return { document: coerceDocument(parsed.document), base: coerceDocument(parsed.base) }
  } catch {
    return null
  }
}

export function storeLocalEdit(edit: LocalEdit | null): void {
  try {
    if (edit) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(edit))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Sem armazenamento, a edição só não sobrevive à navegação.
  }
}
