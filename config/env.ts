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

export const env = {
  apiUrl: getRequiredEnv('VITE_API_URL').replace(/\/$/, ''),
  apiTimeoutMs: getRequiredEnv('VITE_API_TIMEOUT_MS'),
} as const
