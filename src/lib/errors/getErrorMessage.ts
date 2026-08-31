import { AppError } from './AppError';
import { errorRegistry } from './errorRegistry';
import { OPERATION_MESSAGES } from './operationMessages';
import { GENERIC_MESSAGE } from './sharedMessages';

const OPERATION_TABLE: Partial<Record<string, Record<number, string>>> = OPERATION_MESSAGES;

/**
 * Texto PT-BR seguro para exibir para um `AppError`, na mesma cadeia de
 * precedência de `resolveUserMessage` (`error-messaging` capability):
 * código → (operação, status) → mensagem já resolvida no `error.message` →
 * genérico.
 *
 * `error.message` já chega seguro por construção — `normalizeError` nunca
 * põe texto técnico ali, só em `details`/`cause`. Por isso o terceiro degrau
 * não precisa checar mais nada: é sempre exibível, mesmo para erro
 * desconhecido.
 */
export function getErrorMessage(error: AppError): string {
  if (error.code) {
    const byCode = errorRegistry[error.code]?.message;
    if (byCode) return byCode;
  }

  if (error.operation && error.status !== undefined) {
    const byOperation = OPERATION_TABLE[error.operation]?.[error.status];
    if (byOperation) return byOperation;
  }

  return error.message || GENERIC_MESSAGE;
}
