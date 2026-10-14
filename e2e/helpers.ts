import { expect, type Page, type Request } from '@playwright/test'

/** Lê a senha do ambiente; o e2e nunca a tem escrita no código. */
export function e2ePassword(): string {
  const password = process.env.E2E_PASSWORD
  if (!password) throw new Error('E2E_PASSWORD precisa estar definida para rodar o e2e.')
  return password
}

export const USERS = {
  gramado: 'teste.gramado@pagana.com.br',
  central: 'teste.central@pagana.com.br',
} as const

/** Onde `auth.setup.ts` grava o `storageState` de cada usuário de teste. */
export function authFile(user: keyof typeof USERS): string {
  return `e2e/.auth/${user}.json`
}

export async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(e2ePassword())
  await page.getByRole('button', { name: /ENTRAR NO SISTEMA/ }).click()
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
}

/**
 * Registra as escritas (POST/PUT/PATCH/DELETE via fetch/xhr) que o app manda
 * a partir daqui, fora da renovação de sessão (`/auth/refresh`). Os fluxos só
 * leitura assertam que a lista termina vazia.
 */
export function trackWrites(page: Page): Request[] {
  const writes: Request[] = []
  page.on('request', (request) => {
    const isApiCall = ['fetch', 'xhr'].includes(request.resourceType())
    const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
    const isTokenRefresh = new URL(request.url()).pathname.endsWith('/auth/refresh')
    if (isApiCall && isWrite && !isTokenRefresh) {
      writes.push(request)
    }
  })
  return writes
}
