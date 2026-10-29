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
- produção: `false` até o OK da GAV

Com a flag desligada, `/parceiro/*` não existe (redireciona para `/`) e a conta de parceiro
segue o comportamento anterior. No CI, `verify.yml` roda testes e build com `true`; o
`deploy.yml` lê `vars.VITE_PARTNER_WEB` do environment de cada deploy (`elo-staging`,
`elo-prod`) e o `e2e.yml` lê do environment `elo-staging-e2e`. Cadastre a variável nesses
environments.
