# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

## PWA

O Partner Web é instalável (PP-522). O service worker (`sw.js`, gerado por `vite-plugin-pwa` no `npm run build`; config em `vite.config.ts`) **não dá suporte offline**.

- **Pré-cache (só a casca):** `index.html`, JS, CSS, fontes `woff2`, PNG e SVG do bundle. Nada mais é guardado.
- **`/api` nunca vem de cache:** `NetworkOnly` para `/api/*` e para a origem de `VITE_API_URL`. Com a rede fora a chamada falha, em vez de devolver dado velho. Resposta de API e dado de sessão (`localStorage`) não entram no cache do service worker. Não há página offline.
- **Só com `VITE_PARTNER_WEB` ligada:** o registro é do hook `useServiceWorkerUpdate` (`src/pwa/`). A flag é embutida no bundle; desligada, nenhum service worker é registrado.
- **Atualização:** `registerType: 'prompt'`. Ao publicar versão nova, o SW novo espera e a tela mostra "Nova versão disponível" com o botão "Recarregar". A página nunca recarrega sozinha (não perde uma baixa em andamento). Não usamos `autoUpdate` porque ele recarrega sozinho e nunca avisa.
- **Checagem de versão:** o navegador só busca o `sw.js` ao navegar, no máximo a cada ~24 h. Por isso `useServiceWorkerUpdate` pergunta por versão nova a cada 5 min e sempre que o app volta a ficar visível (`registration.update()`, falha offline em silêncio).
- **Instalar:** na área do parceiro, o menu da conta (`AccountMenu`) tem "Instalar o app" (`useInstallPrompt`). Chrome, Edge e Android abrem o prompt nativo; no Safari do iPhone abre a instrução "Compartilhar → Adicionar à Tela de Início". O item some com o app já instalado (modo standalone) e em navegador sem suporte.
- **Ícones:** `npm run pwa:icons` regenera `public/icons/*` e `public/apple-touch-icon.png` a partir de `public/icon-voucher-purple.png`.

### Cabeçalhos de cache na publicação (PP-689)

`.github/workflows/deploy.yml` publica `sw.js`, `registerSW.js` (se o build gerar) e `manifest.webmanifest` com `Cache-Control: no-cache,must-revalidate`, como o `index.html`; o manifesto sai com `Content-Type: application/manifest+json`. Sem hash no nome, como imutáveis eles ficariam um ano em cache e o app instalado nunca veria a versão nova. Assets com hash (inclusive `workbox-*.js`) seguem `public,max-age=31536000,immutable`. A invalidação do CloudFront cobre `/index.html`, `/`, `/sw.js`, `/registerSW.js` e `/manifest.webmanifest`. A cache policy da distribuição (`CachingOptimized`) respeita o `Cache-Control` da origem, então `infra/` não muda. Conferir após publicar:

```bash
for p in sw.js manifest.webmanifest index.html; do curl -sI "https://<host>/$p" | grep -i '^cache-control'; done
```

### Testar a atualização em `vite preview`

O service worker só existe no build (não em `npm run dev`).

1. `VITE_PARTNER_WEB=true npm run build && npm run preview` e abra `http://localhost:4173` (o DevTools, aba Application, mostra o SW ativo e o Cache Storage).
2. Sem fechar a aba, mude algo visível (um texto), rode o build de novo e deixe o `preview` servindo o `dist` novo.
3. Na aba aberta, Application → Service Workers → "Update" (ou recarregue uma vez): aparece o aviso "Nova versão disponível". A página só recarrega ao clicar em "Recarregar".
4. Conferir o cache: o Cache Storage tem só arquivos da casca, nenhuma URL de `/api`. Automatizado em `e2e/pwa-cache.spec.ts` (`E2E_BASE_URL=http://localhost:4173 npx playwright test pwa-cache`).

## Documentação do fluxo

- [Validação em lote do parceiro](docs/validacao-em-lote.md): fila, chaves de idempotência,
  incerteza, reenvio, restauração e limpeza.

## Variáveis de ambiente

Lidas por `config/env.ts` e embutidas no bundle no build (um bundle estático não lê
variável em runtime: trocar o valor exige novo build). Modelo em `.env.example`.

| Variável              | Obrigatória | Significado                                                                                       |
| --------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`        | sim         | URL base da API.                                                                                  |
| `VITE_API_TIMEOUT_MS` | sim         | Timeout das requisições, em ms.                                                                   |
| `VITE_PARTNER_WEB`    | não         | Libera a área do parceiro (`/parceiro/*`, redirecionamento de conta de parceiro e `PartnerNav`). |

`VITE_PARTNER_WEB` aceita `true`/`1` ou `false`/`0`; ausente vale `false`. Valor inválido
falha com mensagem clara. Valor por ambiente:

- dev e staging: `true`
- produção: `true` desde 17/11/2026 (PP-881: a baixa por código na web de prod depende de
  `/parceiro/validar`, que só existe com a flag ligada)

Com a flag desligada, `/parceiro/*` não existe (redireciona para `/`) e a conta de parceiro
segue o comportamento anterior. No CI, `verify.yml` roda testes e build com `true`; o
`deploy.yml` lê `vars.VITE_PARTNER_WEB` do environment de cada deploy (`elo-staging`,
`elo-prod`) e o `e2e.yml` lê do environment `elo-staging-e2e`. Cadastre a variável nesses
environments.
