/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_API_TIMEOUT_MS: number
  /** Opcional: `true`/`1` liga a área do parceiro (`/parceiro`). */
  readonly VITE_PARTNER_WEB?: string
  /** Opcional: `true`/`1` ativa a API mock local com dados fictícios (`src/mocks`). */
  readonly VITE_USE_MOCKS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
