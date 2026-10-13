import { test as setup } from '@playwright/test'
import { authFile, login, USERS } from './helpers'

// Roda uma vez (projeto `setup`, dependência do projeto `chromium` em
// playwright.config.ts) e grava a sessão de cada usuário em `storageState`.
// Os specs que só precisam estar logados consomem o arquivo via
// `test.use({ storageState: authFile(...) })`, sem repetir o login pela UI —
// e sem a senha/tokens aparecendo no trace de cada um deles (ver o comentário
// de `trace` em playwright.config.ts).
//
// Só `teste.central`: nenhum spec lê `authFile('gramado')` (01-login-escopo
// loga o gramado pela UI de propósito, pra exercitar o login de verdade — PP-109
// review). Um setup extra que nada usa só multiplica o jeito da suíte inteira
// falhar: se esse login quebrar (senha trocada, staging lento), o `chromium`
// pula TODOS os specs, 02-05 incluídos, que só dependem do central.
setup('autenticar teste.central', async ({ page }) => {
  await login(page, USERS.central)
  await page.context().storageState({ path: authFile('central') })
})
