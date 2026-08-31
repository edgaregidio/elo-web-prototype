export {
  ApiError,
  NetworkError,
  TimeoutError,
  UnreadableResponseError,
  UploadError,
} from '../api/api-error'
export type { ApiErrorKind, ApiErrorOptions } from '../api/api-error'

export { API_OPERATIONS } from './operations'
export type { ApiOperation } from './operations'

export {
  httpError,
  networkError,
  timeoutError,
  unreadableResponseError,
  uploadError,
} from './factory'

export { userMessageOf } from './userMessageOf'
export { notifyApiError, isReportedGlobally } from './notifyApiError'
export { isCredentialRejection } from './isCredentialRejection'

export { resolveUserMessage } from './resolveUserMessage'
export type { ResolveInput } from './resolveUserMessage'

export { OPERATION_MESSAGES } from './operationMessages'
export {
  API_CODE_MESSAGES,
  CLIENT_CODE_MESSAGES,
  STATUS_MESSAGES,
  GENERIC_MESSAGE,
} from './sharedMessages'
export type { ApiErrorCode, ClientErrorCode, KnownErrorCode } from './sharedMessages'

export type { AppErrorKind } from './ErrorKind'
export { kindFromStatus } from './statusMapper'
export { AppError, isAppError } from './AppError'
export type { ErrorPresenter } from './AppError'
export { errorRegistry } from './errorRegistry'
export { getErrorMessage } from './getErrorMessage'
export { normalizeError } from './normalizeError'
export { webErrorPresenter } from './errorPresenter'
export { isRetryable } from './isRetryable'
