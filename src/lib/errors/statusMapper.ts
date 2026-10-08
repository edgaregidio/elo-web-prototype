import type { AppErrorKind } from './ErrorKind';

/**
 * `status` HTTP → `AppErrorKind`. Determinística: o mesmo status sempre
 * produz a mesma classificação, independentemente de operação ou `code`.
 *
 * `400`/`413`/`405` não estavam na tabela originalmente pedida — decisão
 * registrada em `design.md` (Decisão D7): `400` e `413` (payload grande
 * demais) são tratados como `VALIDATION` (a requisição é malformada, por
 * conteúdo ou por tamanho); `405` cai em `UNKNOWN` (sem tratamento de
 * negócio específico, é essencialmente erro de programação). Ausência de
 * status (falha de rede/timeout/upload, nunca chegou a haver resposta) é
 * `NETWORK`.
 */
export function kindFromStatus(status?: number): AppErrorKind {
  if (status === undefined) return 'NETWORK';

  switch (status) {
    case 401:
      return 'AUTH';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 400:
    case 422:
    case 413:
      return 'VALIDATION';
    case 429:
      return 'RATE_LIMIT';
    default:
      if (status >= 500) return 'SERVER';
      return 'UNKNOWN';
  }
}
