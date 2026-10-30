import { defineConfig, loadEnv } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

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
    plugins: [
      react(),
      tailwindcss(),
      // PP-685: service worker SEM offline. Só a casca do app (index, JS, CSS,
      // fontes, imagens) entra no pré-cache; `/api` passa sempre pela rede e
      // nada mais é guardado em runtime.
      VitePWA({
        // `prompt`, não `autoUpdate`: no `autoUpdate` o plugin recarrega a aba
        // sozinho ao ativar o SW novo e `onNeedRefresh` nunca dispara, o que
        // quebra o aviso "Nova versão disponível" e recarregaria no meio de uma
        // baixa. Em `prompt` o SW novo espera até o operador clicar "Recarregar".
        registerType: 'prompt',
        // O registro é do hook `useServiceWorkerUpdate` (só com VITE_PARTNER_WEB).
        injectRegister: false,
        // Usa o public/manifest.webmanifest (PP-683).
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          // Únicas regras de runtime, ambas NetworkOnly: /api nunca vem de
          // cache. O Workbox casa RegExp contra a URL COMPLETA (https://host/...),
          // então `/^\/api\//` nunca casaria: o caminho vai numa função. A segunda
          // cobre a API em outra origem (VITE_API_URL absoluta, caso de staging e
          // prod). Sem página offline.
          runtimeCaching: [
            {
              urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            ...(/^https?:\/\//.test(apiUrl)
              ? [
                  {
                    // Fim de segmento: `.../v1` não pega `.../v10`.
                    urlPattern: new RegExp(
                      `^${apiUrl.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:[/?#]|$)`,
                    ),
                    handler: 'NetworkOnly' as const,
                  },
                ]
              : []),
          ],
        },
      }),
    ],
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
