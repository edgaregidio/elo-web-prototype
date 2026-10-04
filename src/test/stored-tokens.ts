import { readSession } from '../features/auth/storage/token-store'

/** Só para os testes: o par guardado agora (o app pergunta via `readSession`). */
export function getTokens() {
  return readSession().tokens
}
