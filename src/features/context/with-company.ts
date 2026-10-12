import { COMPANY_PARAM } from './context-params'

/**
 * `to` com `?empresa=` preservado, para navegar sem perder a empresa do
 * contexto de trabalho (PP-98). `null`/ausente: `to` sai como está. `to` pode
 * já ter sua própria query string (ex.: destinos da busca global, `?q=...`),
 * daí entrar com `&` em vez de `?` quando for o caso.
 */
export function withCompany(to: string, companyId: string | null): string {
  if (!companyId) return to
  const separator = to.includes('?') ? '&' : '?'
  return `${to}${separator}${COMPANY_PARAM}=${encodeURIComponent(companyId)}`
}
