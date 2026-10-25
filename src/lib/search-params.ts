/**
 * `true` quando o valor é a serialização de um valor ausente — o texto
 * `"undefined"` ou `"null"` que um link montado sobre um campo inexistente
 * deixa na URL.
 *
 * `establishment=undefined` é o caso real (PP-323): o link foi corrigido, mas o
 * endereço já salvo, colado ou guardado na sessão continua chegando. Nenhum
 * parâmetro desta base tem "undefined" ou "null" como valor legítimo.
 */
export function isAbsentSerialization(value: string | null): boolean {
  return value === 'undefined' || value === 'null'
}

/**
 * O valor do parâmetro na URL, ou `null` quando ele não está lá OU é a
 * serialização de um valor ausente (ver `isAbsentSerialization`).
 *
 * Todo leitor de filtro que não passa por `useListState` (ex.: o Fechamento)
 * deve ler por aqui, senão o texto "undefined" vira filtro preenchido e uma
 * consulta que a API recusa.
 */
export function presentParam(searchParams: URLSearchParams, name: string): string | null {
  const raw = searchParams.get(name)
  return isAbsentSerialization(raw) ? null : raw
}
