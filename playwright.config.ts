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
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Loga cada usuário de teste UMA vez e grava `storageState` (ver
      // `e2e/auth.setup.ts`). `trace: 'off'`: é o único lugar onde a senha de
      // staging (`E2E_PASSWORD`) é digitada de verdade, e um trace guardaria o
      // valor no artefato de `playwright-report` por 14 dias (`e2e.yml`), que
      // qualquer leitor do repositório pode baixar — mesmo risco que o `trace`
      // global cobriria sem este recorte.
      name: 'setup',
      testMatch: 'auth.setup.ts',
      use: { trace: 'off' },
    },
    {
      name: 'chromium',
      testMatch: '**/*.spec.ts',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
})
