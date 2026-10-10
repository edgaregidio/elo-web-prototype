import { AppError } from './AppError';
import { errorRegistry } from './errorRegistry';
import { GENERIC_MESSAGE } from './sharedMessages';

/**
 * Texto PT-BR seguro para exibir para um `AppError`: código conhecido →
 * mensagem já resolvida em `error.message` → genérico.
 *
 * O passo por `code` é parte do contrato de paridade com a Web (ver
 * `parity.test.ts`): resolve de forma independente de como o `AppError` foi
 * construído, então funciona tanto para um erro que já passou por
 * `normalizeError` quanto para um `AppError` montado à mão com `code`.
 *
 * NÃO repete a busca por `(operação, status)` — essa já rodou dentro de
 * `resolveUserMessage`, na criação do erro (`normalizeError`/`httpError`), e
 * `error.message` já reflete o resultado. Repeti-la aqui reclassificava
 * erros que a cadeia original deixa de propósito fora dela: um
 * `UnreadableResponseError` (gateway HTML) carrega `status`/`operation` só
 * para diagnóstico, mas a mensagem certa pra ele é sempre a genérica de
 * "resposta inesperada" — um 404 de gateway não pode virar "não encontramos
 * esse brinde" só porque `voucher.get`/404 tem entrada no catálogo.
 */
export function getErrorMessage(error: AppError): string {
  if (error.code) {
    const byCode = errorRegistry[error.code]?.message;
    if (byCode) return byCode;
  }

  return error.message || GENERIC_MESSAGE;
}
