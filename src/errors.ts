import type { MiMoErrorResponse } from "./types.js";

/**
 * Base error class for all MiMo API errors.
 *
 * Every error exposes the HTTP `status`, the raw `headers`, and the parsed
 * `error` body (if available) so callers can implement fine-grained retry or
 * fallback logic.
 */
export class MiMoError extends Error {
  /** HTTP status code (0 for network errors). */
  readonly status: number;
  /** Response headers (empty for network errors). */
  readonly headers: Record<string, string>;
  /** Parsed error body from the API. */
  readonly error: MiMoErrorResponse["error"] | undefined;
  /** The raw request ID returned by the API, if any. */
  readonly requestId: string | undefined;

  constructor(
    message: string,
    status: number,
    headers: Record<string, string> = {},
    error?: MiMoErrorResponse["error"],
  ) {
    super(message);
    this.name = "MiMoError";
    this.status = status;
    this.headers = headers;
    this.error = error;
    this.requestId = headers["x-request-id"] ?? headers["request-id"];
  }
}

/** 400 — Invalid request format, missing parameters, or out-of-range values. */
export class BadRequestError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Bad request — check parameters and message format.", 400, headers, error);
    this.name = "BadRequestError";
  }
}

/** 401 — Missing, invalid, or mismatched API key. */
export class AuthenticationError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Authentication failed — check your API key.", 401, headers, error);
    this.name = "AuthenticationError";
  }
}

/** 402 — Insufficient account balance. */
export class InsufficientBalanceError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Insufficient balance — please recharge your account.", 402, headers, error);
    this.name = "InsufficientBalanceError";
  }
}

/** 403 — Region blocked or API key restricted by risk control. */
export class ForbiddenError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Forbidden — service unavailable in this region or key restricted.", 403, headers, error);
    this.name = "ForbiddenError";
  }
}

/** 404 — Endpoint or model not found. */
export class NotFoundError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Not found — verify the model or endpoint exists.", 404, headers, error);
    this.name = "NotFoundError";
  }
}

/** 421 — Content filtered by safety system. */
export class ContentFilterError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Content filtered — avoid unsafe or sensitive content.", 421, headers, error);
    this.name = "ContentFilterError";
  }
}

/** 429 — Rate limit exceeded or Token Plan quota exhausted. */
export class RateLimitError extends MiMoError {
  /** Seconds until the rate limit resets, if reported. */
  readonly retryAfter: number | undefined;

  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Rate limit exceeded — slow down or upgrade your plan.", 429, headers, error);
    this.name = "RateLimitError";
    const ra = headers["retry-after"];
    if (ra) this.retryAfter = Number.parseInt(ra, 10);
  }
}

/** 500 — Internal server error on MiMo's side. */
export class InternalServerError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Internal server error — try again later.", 500, headers, error);
    this.name = "InternalServerError";
  }
}

/** 503 — Server overloaded due to high traffic. */
export class ServiceUnavailableError extends MiMoError {
  constructor(headers: Record<string, string>, error?: MiMoErrorResponse["error"]) {
    super(error?.message ?? "Service unavailable — server is overloaded, try again shortly.", 503, headers, error);
    this.name = "ServiceUnavailableError";
  }
}

/** Network / timeout error (no HTTP response received). */
export class NetworkError extends MiMoError {
  constructor(message: string, cause?: unknown) {
    super(message, 0);
    this.name = "NetworkError";
    if (cause !== undefined) {
      (this as unknown as { cause: unknown }).cause = cause;
    }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Factory
// ──────────────────────────────────────────────────────────────────────────────

const ERROR_MAP: Record<number, new (h: Record<string, string>, e?: MiMoErrorResponse["error"]) => MiMoError> = {
  400: BadRequestError,
  401: AuthenticationError,
  402: InsufficientBalanceError,
  403: ForbiddenError,
  404: NotFoundError,
  421: ContentFilterError,
  429: RateLimitError,
  500: InternalServerError,
  503: ServiceUnavailableError,
};

/** Create the appropriate typed error from an HTTP response. */
export function createApiError(
  status: number,
  headers: Record<string, string>,
  body?: MiMoErrorResponse,
): MiMoError {
  const ErrorClass = ERROR_MAP[status];
  if (ErrorClass) return new ErrorClass(headers, body?.error);
  return new MiMoError(
    body?.error?.message ?? `HTTP ${status}`,
    status,
    headers,
    body?.error,
  );
}

/** Whether the error is transient and worth retrying. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof RateLimitError) return true;
  if (error instanceof InternalServerError) return true;
  if (error instanceof ServiceUnavailableError) return true;
  if (error instanceof NetworkError) return true;
  return false;
}
