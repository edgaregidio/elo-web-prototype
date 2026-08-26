import js from '@eslint/js'
import globals from 'globals'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import unusedImports from 'eslint-plugin-unused-imports'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist/**', 'build/**', 'coverage/**', 'node_modules/**', '.claude/**']),
  {
    files: ['**/*.{ts,tsx}'],

    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      prettier,
    ],

    languageOptions: {
      globals: globals.browser,
    },

    plugins: {
      'unused-imports': unusedImports,
    },

    rules: {
      /*
       * Limite de caracteres por linha.
       * Algumas exceções evitam alertas difíceis de corrigir.
       */
      'max-len': [
        'warn',
        {
          code: 100,
          ignoreUrls: true,
          ignoreStrings: true,
          ignoreTemplateLiterals: true,
          ignoreComments: false,
        },
      ],

      /*
       * Remove imports não utilizados com eslint --fix.
       */
      'unused-imports/no-unused-imports': 'error',

      /*
       * Desliga a regra padrão para não gerar avisos duplicados.
       */
      '@typescript-eslint/no-unused-vars': 'off',

      /*
       * Identifica variáveis e argumentos não utilizados.
       * Prefixar com _ permite manter parâmetros obrigatórios.
       */
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],

      /*
       * Regras propositalmente flexíveis.
       */
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
])
