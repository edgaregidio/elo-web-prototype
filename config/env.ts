function getRequiredEnv(name: string): string {
  const envObj = typeof import.meta !== 'undefined' && import.meta.env
  const value = envObj[name]

  if (!value) {
    throw new Error(`Variável de ambiente obrigatória não definida no arquivo .env: ${name}`)
  }

  return value
}

export const env = {
  apiUrl: getRequiredEnv('VITE_API_URL').replace(/\/$/, ''),
  apiTimeoutMs: getRequiredEnv('VITE_API_TIMEOUT_MS'),
} as const
