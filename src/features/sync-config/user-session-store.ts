/**
 * Um valor por usuário em `sessionStorage` — some ao fechar a aba, e outro
 * superadmin que entre na mesma aba não herda o do anterior. `parse` confere
 * o que foi lido (guardado corrompido ou de outra versão da tela vira
 * `null`, nunca um valor completado). Qualquer falha de armazenamento (aba
 * privada, cota) só desliga a conveniência.
 */
export function createUserSessionStore<T>(name: string, parse: (raw: unknown) => T | null) {
  const key = (userId: string) => `pagana:sync-config:${name}:${userId}`
  return {
    load(userId: string): T | null {
      try {
        const raw = sessionStorage.getItem(key(userId))
        return raw ? parse(JSON.parse(raw)) : null
      } catch {
        return null
      }
    },
    store(userId: string, value: T | null): void {
      try {
        if (value === null) sessionStorage.removeItem(key(userId))
        else sessionStorage.setItem(key(userId), JSON.stringify(value))
      } catch {
        // Sem armazenamento, o valor só não sobrevive à navegação.
      }
    },
  }
}
