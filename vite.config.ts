import { defineConfig, loadEnv } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiUrl = env.VITE_API_URL

  if (!apiUrl) {
    throw new Error('VITE_API_URL precisa ser definida no arquivo .env')
  }

  // Mesmo contrato de `config/env.ts`: sem isto, um valor digitado errado só
  // estouraria no navegador, depois do deploy, em vez de falhar o build.
  const partnerWeb = env.VITE_PARTNER_WEB?.trim()
  if (partnerWeb && !['true', '1', 'false', '0'].includes(partnerWeb)) {
    throw new Error(
      `VITE_PARTNER_WEB com valor inválido no arquivo .env: "${partnerWeb}" (use true, false, 1 ou 0)`,
    )
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: apiUrl,
          changeOrigin: true,
          secure: false,
          rewrite: (path: string) => path.replace(/^\/api/, ''),
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      // Fixo, não "o fuso de quem roda o teste": testes de agrupamento por
      // dia (extrato detalhado) comparam contra `America/Sao_Paulo` por
      // dentro; sem isto, o mesmo teste passa num dev machine e falha num
      // runner de CI num fuso diferente (ou vice-versa).
      env: { TZ: 'America/Sao_Paulo' },
      // Extends Vitest's own defaults (node_modules, .git) instead of
      // replacing them — only adding `.claude/**` so stray local worktree
      // checkouts under .claude/worktrees/* aren't swept into the suite.
      exclude: [...configDefaults.exclude, '.claude/**', 'e2e/**'],
      // localStorage fix: see src/test/setup.ts — a Node-version-independent
      // polyfill guard, not a CLI flag here (Node's own native webstorage
      // global behaves inconsistently across Node versions; see that file's
      // comment for the full explanation).
    },
  }
})
