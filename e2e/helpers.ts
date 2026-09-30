import { expect, type Page } from '@playwright/test'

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

export async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(e2ePassword())
  await page.getByRole('button', { name: /ENTRAR NO SISTEMA/ }).click()
  await expect(page).not.toHaveURL(/\/login/)
}
