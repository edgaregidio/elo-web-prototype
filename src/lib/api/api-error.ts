export interface ApiErrorOptions {
  message: string;
  status?: number;
  code?: string;
  cause?: unknown;
  responseBody?: unknown;
}

export class ApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly responseBody?: unknown;

  constructor(options: ApiErrorOptions) {
    super(options.message, {
      cause: options.cause,
    });

    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.responseBody = options.responseBody;
  }

  get isNetworkError(): boolean {
    return this.status === undefined;
  }

  get isServerError(): boolean {
    return this.status !== undefined && this.status >= 500;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }
}
