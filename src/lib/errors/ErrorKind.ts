/**
 * Classificação de negócio de um `AppError`, derivada do status HTTP (ou do
 * tipo de falha, quando não há resposta) — nunca do `code`, que já tem sua
 * própria camada de resolução em `errorRegistry`/`getErrorMessage`.
 *
 * Existe para decisões que não podem depender de texto de mensagem nem de um
 * `code` que pode estar ausente: política de retry (`transient-error-retry`),
 * apresentação padrão por categoria. `AUTH`/`FORBIDDEN`/etc. aqui é distinto
 * do `kind` de transporte em `VoucherApiError` (`'http'|'network'|...`) — os
 * dois convivem, um não substitui o outro.
 */
export type AppErrorKind =
  | 'AUTH'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'RATE_LIMIT'
  | 'SERVER'
  | 'NETWORK'
  | 'UNKNOWN';
