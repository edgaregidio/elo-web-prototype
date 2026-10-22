/** Última empresa escolhida no contexto de trabalho. */
export const COMPANY_STORAGE_KEY = 'elo.context.company'

// localStorage pode lançar (modo privado, cota esgotada, bloqueio do
// navegador): lembrar a empresa é conveniência, então falhar é silencioso.

export function readStoredCompany(): string | null {
  try {
    return localStorage.getItem(COMPANY_STORAGE_KEY)
  } catch {
    return null
  }
}

/** `null` esquece a escolha ("Todas as empresas", para a Pagana sem vínculo). */
export function writeStoredCompany(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(COMPANY_STORAGE_KEY)
    else localStorage.setItem(COMPANY_STORAGE_KEY, id)
  } catch {
    // Armazenamento indisponível: a URL continua valendo nesta sessão.
  }
}
