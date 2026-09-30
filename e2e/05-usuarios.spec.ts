import { expect, test, type Page, type Request } from '@playwright/test'
import { login, USERS } from './helpers'

// Seletores lidos de:
// - src/pages/Users.tsx: título "Usuários", trilha Início › Administração ›
//   Usuários (src/components/@core/PageHeader.tsx: <nav aria-label="Trilha">),
//   ação de linha "Editar Usuário" e botão "Novo usuário" → /usuarios/novo.
// - src/pages/UserCreatePage.tsx: título "Novo usuário", seção "Dados do
//   Usuário", botão "Salvar" (NUNCA clicado); a trilha tem link "Usuários".
// Sem salvar: o teste falha se o app mandar qualquer escrita à API.

/** Escritas feitas pelo app (fetch/xhr), fora da renovação de sessão. */
function trackWrites(page: Page): Request[] {
  const writes: Request[] = []
  page.on('request', (request) => {
    const isApiCall = ['fetch', 'xhr'].includes(request.resourceType())
    if (isApiCall && request.method() !== 'GET' && !/\/auth\//.test(request.url())) {
      writes.push(request)
    }
  })
  return writes
}

test('usuários: lista e formulário, sem salvar (teste.central)', async ({ page }) => {
  await test.step('login', async () => {
    await login(page, USERS.central)
  })

  const writes = trackWrites(page)
  const trail = page.getByRole('navigation', { name: 'Trilha' })

  await test.step('abrir Usuários', async () => {
    await page.goto('/usuarios')
    await expect(page.getByRole('heading', { level: 1, name: 'Usuários' })).toBeVisible()
    await expect(trail).toContainText('Início')
    await expect(trail).toContainText('Administração')
    await expect(trail.getByText('Usuários', { exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  await test.step('a lista tem ao menos um usuário', async () => {
    await expect(
      page.getByRole('button', { name: 'Editar Usuário' }).first(),
      'a lista de usuários veio vazia',
    ).toBeVisible({ timeout: 20_000 })
  })

  await test.step('abrir o formulário de novo usuário', async () => {
    await page.getByRole('button', { name: /Novo usuário/ }).click()
    await expect(page).toHaveURL(/\/usuarios\/novo$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Novo usuário' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Dados do Usuário' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Salvar' })).toBeVisible()
  })

  await test.step('sair pela trilha sem submeter', async () => {
    await trail.getByRole('link', { name: 'Usuários' }).click()
    await expect(page).toHaveURL(/\/usuarios(\?.*)?$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Usuários' })).toBeVisible()
    expect(
      writes.map((request) => `${request.method()} ${request.url()}`),
      'sem salvar: nenhuma escrita deveria ter sido enviada à API',
    ).toEqual([])
  })
})
