function getRequiredEnv(name: keyof ImportMetaEnv): string {
  const value = import.meta.env[name];

  if (!value) {
    throw new Error(`Variável de ambiente obrigatória não definida: ${name}`);
  }

  return value;
}

export const env = {
  apiUrl: getRequiredEnv("VITE_API_URL").replace(/\/$/, ""),
  apiTimeoutMs: getRequiredEnv("VITE_API_TIMEOUT_MS"),
} as const;
