/**
 * A resposta não tem o formato que a tela conhece. Melhor parar com um erro
 * do que adivinhar: um documento "completado" com vazios viraria TODOS.
 */
export class UnexpectedSyncConfigResponseError extends Error {
  constructor(detail: string) {
    super(`Resposta de /sync-config fora do formato esperado: ${detail}`)
    this.name = 'UnexpectedSyncConfigResponseError'
  }
}
