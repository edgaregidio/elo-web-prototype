import { defineConfig, devices } from '@playwright/test'

// A URL vem do ambiente do runner, nunca de `src/`. Sem ela o e2e não roda:
// melhor falhar alto do que apontar para um lugar por omissão.
const baseURL = process.env.E2E_BASE_URL
if (!baseURL) throw new Error('E2E_BASE_URL precisa estar definida para rodar o e2e.')

export default defineConfig({
  testDir: './e2e',
  // Staging é compartilhado: um fluxo por vez, sem paralelismo.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    // `trace: 'off'`, globalmente (PP-109 review, rounds 2 e 3). Desligar só
    // no projeto `setup` escondia a AÇÃO do login (a senha digitada), mas os
    // specs 02-05 partem de `storageState: authFile('central')`, e o trace
    // do Playwright 1.63 grava `context._options` — o storageState já lido,
    // tokens incluídos — no evento `context-options` do `trace.zip`, além do
    // header `Authorization` de cada request no painel de rede. Com
    // `retain-on-failure` + `retries: 1` (`e2e.yml`), qualquer falha nesses
    // specs publicava o trace em `test-results/`/`playwright-report/` por 14
    // dias — baixável por qualquer leitor do repositório, e suficiente para
    // renovar a sessão do `teste.central` (refresh de 30 dias). `screenshot`
    // continua ligado: não carrega segredo nenhum e ainda dá o que precisa
    // pra depurar uma falha.
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Loga cada usuário de teste UMA vez e grava `storageState` (ver
      // `e2e/auth.setup.ts`). Sem trace por construção, herdado do `use`
      // global acima.
      name: 'setup',
      testMatch: 'auth.setup.ts',
    },
    {
      name: 'chromium',
      testMatch: '**/*.spec.ts',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
})
