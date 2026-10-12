import { API_CODE_MESSAGES, CLIENT_CODE_MESSAGES } from './sharedMessages';

/**
 * Catálogo de erros conhecidos, indexado por `code`, no formato que
 * `getErrorMessage` consome. Reexpõe `sharedMessages.ts` em vez de duplicar
 * os códigos — a fonte da verdade continua sendo um dicionário só, com a
 * mesma disciplina de paridade entre App e Web que já existia.
 *
 * Nenhum código aqui é inventado: são os mesmos já emitidos por
 * `apps/voucher-api/src/common/api-error.ts` (camada 1) mais os sintéticos
 * de cliente (camada 1b) que `sharedMessages.ts` já mantinha.
 */
export const errorRegistry: Record<string, { message: string }> = Object.fromEntries(
  Object.entries({ ...API_CODE_MESSAGES, ...CLIENT_CODE_MESSAGES }).map(([code, message]) => [
    code,
    { message },
  ]),
);
