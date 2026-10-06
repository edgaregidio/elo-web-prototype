import { notify } from '../../components/@core/CustomToast'
import type { AppError, ErrorPresenter } from './AppError'
import type { AppErrorKind } from './ErrorKind'
import { getErrorMessage } from './getErrorMessage'

const DEFAULT_TITLE_BY_KIND: Record<AppErrorKind, string> = {
  AUTH: 'Não foi possível confirmar sua identidade',
  FORBIDDEN: 'Sem permissão',
  NOT_FOUND: 'Não encontrado',
  VALIDATION: 'Dados inválidos',
  CONFLICT: 'Conflito',
  RATE_LIMIT: 'Muitas tentativas',
  SERVER: 'Instabilidade no sistema',
  NETWORK: 'Falha de conexão',
  UNKNOWN: 'Algo deu errado',
}

/**
 * `ErrorPresenter` da Web — a apresentação global de erro (`error-presentation`
 * capability), usando o `notify.error` já existente (`sonner` via
 * `CustomToast.tsx`). Deliberadamente "burro": não decide sozinho se deve
 * ficar calado quando o banner `SystemUnavailable` já cobriu a falha — essa
 * decisão continua em `isReportedGlobally`, no call site (`notifyApiError.ts`
 * e o default do `MutationCache`), porque só o call site tem o erro cru
 * (`ApiError`) antes de normalizar, e é lá que a distinção upload-vs-rede
 * precisa ser feita (ver `design.md`, Decisão D1 e o teste de
 * `notifyApiError`).
 */
export const webErrorPresenter: ErrorPresenter = {
  present(error: AppError, context?: { title?: string }): void {
    notify.error(context?.title ?? DEFAULT_TITLE_BY_KIND[error.kind], getErrorMessage(error))
  },
}
