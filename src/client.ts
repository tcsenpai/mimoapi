import type { MiMoConfig, MiMoErrorResponse } from "./types.js";
import { createApiError, isRetryable, NetworkError, type MiMoError } from "./errors.js";

// ──────────────────────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────────────────────

const DEFAULT_BASE_URL = "https://api.xiaomimimo.com";
const DEFAULT_TIMEOUT = 300_000; // 5 minutes
const DEFAULT_MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY = 1_000; // 1 second

// ──────────────────────────────────────────────────────────────────────────────
// HTTP Client
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Low-level HTTP client that handles authentication, retries with exponential
 * backoff, and timeout management.
 *
 * This is intentionally not exported — users interact with `MiMo` or the
 * resource-specific helpers.
 */
export class HTTPClient {
  readonly baseURL: string;
  readonly apiKey: string;
  readonly timeout: number;
  readonly maxRetries: number;
  readonly defaultHeaders: Record<string, string>;
  private _fetch: typeof fetch;

  constructor(config: MiMoConfig) {
    const key = config.apiKey ?? getEnvApiKey();
    if (!key) {
      throw new Error(
        "MiMo API key is required. Pass `apiKey` in the config or set the MIMO_API_KEY environment variable.",
      );
    }
    this.apiKey = key;
    this.baseURL = (config.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeout = config.timeout ?? DEFAULT_TIMEOUT;
    this.maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.defaultHeaders = config.defaultHeaders ?? {};
    this._fetch = config.fetch ?? globalThis.fetch;
  }

  /**
   * Send a request with automatic retry on transient errors.
   *
   * Returns the raw `Response` — callers are responsible for reading the body.
   * This keeps the client flexible for both JSON and streaming responses.
   */
  async request(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<Response> {
    const url = `${this.baseURL}${path}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
      ...this.defaultHeaders,
      ...extraHeaders,
    };

    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        try {
          const response = await this._fetch(url, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal: controller.signal,
          });

          if (!response.ok) {
            const error = await this.parseErrorResponse(response);
            throw error;
          }

          return response;
        } finally {
          clearTimeout(timeoutId);
        }
      } catch (error) {
        lastError = error;

        // Network / abort errors → wrap and possibly retry
        if (error instanceof DOMException && error.name === "AbortError") {
          lastError = new NetworkError(`Request timed out after ${this.timeout}ms`);
        } else if (error instanceof TypeError && error.message.includes("fetch")) {
          lastError = new NetworkError(`Network error: ${error.message}`, error);
        }

        if (attempt < this.maxRetries && isRetryable(lastError)) {
          const delay = this.getRetryDelay(attempt, lastError);
          await sleep(delay);
          continue;
        }

        throw lastError;
      }
    }

    // Should be unreachable, but TypeScript needs it
    throw lastError;
  }

  /**
   * Send a request and parse the JSON response.
   */
  async requestJSON<T>(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    const response = await this.request(method, path, body, extraHeaders);
    return (await response.json()) as T;
  }

  // ────────────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────────────

  private async parseErrorResponse(response: Response): Promise<MiMoError> {
    const headers = toHeadersRecord(response.headers);
    let body: { error: { message: string; type: string; code: string } } | undefined;

    try {
      body = await response.json();
    } catch {
      // Response body isn't JSON — that's fine
    }

    return createApiError(response.status, headers, body as MiMoErrorResponse | undefined);
  }

  private getRetryDelay(attempt: number, error: unknown): number {
    // Use Retry-After header if available
    if (error instanceof Error && "retryAfter" in error) {
      const ra = (error as MiMoError & { retryAfter?: number }).retryAfter;
      if (ra !== undefined && !Number.isNaN(ra)) return ra * 1_000;
    }

    // Exponential backoff with jitter
    const base = INITIAL_RETRY_DELAY * 2 ** attempt;
    const jitter = Math.random() * 0.5 * base;
    return base + jitter;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Utilities
// ──────────────────────────────────────────────────────────────────────────────

function getEnvApiKey(): string | undefined {
  try {
    // @ts-ignore — works in Node, silent in browser
    return process.env.MIMO_API_KEY ?? process.env.mimo_api_key;
  } catch {
    return undefined;
  }
}

function toHeadersRecord(headers: Headers): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((value, key) => {
    record[key] = value;
  });
  return record;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
