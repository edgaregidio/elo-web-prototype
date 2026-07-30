import { env } from "../../../config/env";
import { ApiError } from "./api-error";
import { reportApiUnavailable } from "./api-events";

const DEFAULT_TIMEOUT_MS  = env.apiTimeoutMs ?? 15_000;

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  timeoutMs?: number;

  /**
     * Impede que uma falha desta requisição dispare uma verificação de health.
     *
     * Deve ser true para a própria rota /health, evitando recursão.
     */
  skipHealthNotification?: boolean
}

function createRequestUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  return `${env.apiUrl}${normalizedPath}`;
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined
  }

  const contentType = response.headers.get("content-type")
  if (contentType?.includes("application/json")) {
    return response.json()
  }

  return response.text() || undefined
}

function shouldNotifyHealth(error: ApiError): boolean {
  return error.isNetworkError || error.isServerError;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    body,
    timeoutMs = Number(DEFAULT_TIMEOUT_MS),
    skipHealthNotification = false,
    signal: externalSignal,
    ...requestOptions
  } = options;

  const timeoutController = new AbortController()

  const timeoutId = window.setTimeout(() => {
    timeoutController.abort(
      new DOMException("Tempo limite da requisição excedido", "TimeoutError")
    )
  }, timeoutMs)

  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutController.signal]) : timeoutController.signal

  try {
    const response = await fetch(createRequestUrl(path), {
      ...requestOptions,
      signal,
      headers: {
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })

    const responseBody = await parseResponseBody(response)

    if (!response.ok) {
      const error = new ApiError({
        message: `A API respondeu com status ${response.status}`,
        status: response.status,
        responseBody,
      })

      if (!skipHealthNotification && shouldNotifyHealth(error)) {
        reportApiUnavailable()
      }

      throw error
    }

    return responseBody as T
  } catch (error) {
    if (error instanceof ApiError) throw error

    const apiError = new ApiError({
      message: error instanceof Error ? error.message : "Não foi possível realizar a requisição",
      cause: error
    })

    if (!skipHealthNotification) reportApiUnavailable()

    throw apiError
  } finally {
    window.clearTimeout(timeoutId)
  }
}
