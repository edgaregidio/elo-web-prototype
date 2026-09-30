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
