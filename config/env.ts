function getRequiredEnv(name: string): string {
  /*
   * `import.meta.env` é indexado por nome dinâmico, e o tipo gerado pelo Vite
   * declara só as chaves conhecidas. O cast é o que permite ler uma variável
   * pelo nome em runtime sem afrouxar o tipo em todo o resto do arquivo.
   *
   * O guard de `typeof` continua: em ambiente sem `import.meta` (um runner de
   * teste em CommonJS, por exemplo) o acesso direto lançaria antes de chegar
   * na mensagem de erro útil abaixo.
   */
  const envObj = (typeof import.meta !== 'undefined' ? import.meta.env : {}) as Record<
    string,
    string | undefined
  >
  const value = envObj[name]

  if (!value) {
    throw new Error(`Variável de ambiente obrigatória não definida no arquivo .env: ${name}`)
  }

  return value
}

/**
 * Flag opcional: ausente (ou vazia) vale `false`. Só aceita `true`/`1` e
 * `false`/`0` — um valor digitado errado (`ture`, `yes`) lança em vez de
 * desligar a flag em silêncio e esconder o erro de configuração.
 */
function getOptionalBooleanEnv(name: string): boolean {
  // Mesmo cast e mesmo guard de `getRequiredEnv` (ver o comentário lá).
  const envObj = (typeof import.meta !== 'undefined' ? import.meta.env : {}) as Record<
    string,
    string | undefined
  >
  const value = envObj[name]?.trim()

  if (!value) return false
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false

  throw new Error(
    `Variável de ambiente com valor inválido no arquivo .env: ${name} (use true, false, 1 ou 0)`,
  )
}

export const env = {
  apiUrl: getRequiredEnv('VITE_API_URL').replace(/\/$/, ''),
  apiTimeoutMs: getRequiredEnv('VITE_API_TIMEOUT_MS'),
  // Área do parceiro (`/parceiro`, PP-509): desligada até a área ficar pronta.
  partnerWeb: getOptionalBooleanEnv('VITE_PARTNER_WEB'),
  // API mock local com dados fictícios (`src/mocks/`) para rodar sem backend.
  useMocks: getOptionalBooleanEnv('VITE_USE_MOCKS'),
} as const
