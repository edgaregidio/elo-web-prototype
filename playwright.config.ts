import { defineConfig, devices } from '@playwright/test'

// A URL vem do ambiente do runner, nunca de `src/`. Sem ela o e2e não roda:
// melhor falhar alto do que apontar para um lugar por omissão.
const baseURL = process.env.E2E_BASE_URL
if (!baseURL) throw new Error('E2E_BASE_URL precisa estar definida para rodar o e2e.')

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
