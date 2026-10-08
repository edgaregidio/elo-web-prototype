import { test as setup } from '@playwright/test'
import { authFile, login, USERS } from './helpers'

// Roda uma vez (projeto `setup`, dependência do projeto `chromium` em
// playwright.config.ts) e grava a sessão de cada usuário em `storageState`.
// Os specs que só precisam estar logados consomem o arquivo via
// `test.use({ storageState: authFile(...) })`, sem repetir o login pela UI —
// e sem a senha/tokens aparecendo no trace de cada um deles (ver o comentário
// de `trace` em playwright.config.ts).

setup('autenticar teste.central', async ({ page }) => {
  await login(page, USERS.central)
  await page.context().storageState({ path: authFile('central') })
})

setup('autenticar teste.gramado', async ({ page }) => {
  await login(page, USERS.gramado)
  await page.context().storageState({ path: authFile('gramado') })
})
