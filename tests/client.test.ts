import { describe, it, expect, vi, beforeEach } from "vitest";
import { HTTPClient } from "../src/client.js";
import { MiMoError, RateLimitError, BadRequestError, InternalServerError, NetworkError, isRetryable } from "../src/errors.js";

// ──────────────────────────────────────────────────────────────────────────────
// Test helpers
// ──────────────────────────────────────────────────────────────────────────────

function mockFetch(response: Response | (() => Promise<Response>)) {
  const fn = typeof response === "function" ? response : () => Promise.resolve(response);
  return vi.fn(fn) as unknown as typeof globalThis.fetch;
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function errorResponse(status: number, message: string) {
  return new Response(JSON.stringify({ error: { message, type: "error", code: String(status) } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// ──────────────────────────────────────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────────────────────────────────────

describe("HTTPClient", () => {
  it("requires an API key", () => {
    // Temporarily clear env var
    const original = process.env.MIMO_API_KEY;
    delete process.env.MIMO_API_KEY;

    expect(() => new HTTPClient({})).toThrow("API key is required");

    process.env.MIMO_API_KEY = original;
  });

  it("accepts apiKey from config", () => {
    const client = new HTTPClient({ apiKey: "test-key" });
    expect(client.apiKey).toBe("test-key");
  });

  it("reads MIMO_API_KEY from environment", () => {
    const original = process.env.MIMO_API_KEY;
    process.env.MIMO_API_KEY = "env-key";

    const client = new HTTPClient({});
    expect(client.apiKey).toBe("env-key");

    process.env.MIMO_API_KEY = original;
  });

  it("sends correct headers", async () => {
    let capturedHeaders: Record<string, string> = {};
    const fetchMock = mockFetch(async (url, init) => {
      capturedHeaders = Object.fromEntries(new Headers(init?.headers as HeadersInit).entries());
      return jsonResponse({ id: "test", object: "chat.completion", created: 0, model: "test", choices: [], usage: null });
    });

    const client = new HTTPClient({ apiKey: "test-key", fetch: fetchMock });
    await client.request("POST", "/v1/test", { foo: "bar" });

    expect(capturedHeaders["authorization"]).toBe("Bearer test-key");
    expect(capturedHeaders["content-type"]).toBe("application/json");
  });

  it("sends custom default headers", async () => {
    let capturedHeaders: Record<string, string> = {};
    const fetchMock = mockFetch(async (url, init) => {
      capturedHeaders = Object.fromEntries(new Headers(init?.headers as HeadersInit).entries());
      return jsonResponse({ ok: true });
    });

    const client = new HTTPClient({
      apiKey: "key",
      fetch: fetchMock,
      defaultHeaders: { "X-Custom": "value" },
    });
    await client.request("GET", "/test");

    expect(capturedHeaders["x-custom"]).toBe("value");
  });

  it("parses JSON responses", async () => {
    const body = { id: "123", model: "mimo-v2.5-pro" };
    const fetchMock = mockFetch(jsonResponse(body));

    const client = new HTTPClient({ apiKey: "key", fetch: fetchMock });
    const result = await client.requestJSON("GET", "/test");

    expect(result).toEqual(body);
  });

  it("throws typed errors for HTTP failures", async () => {
    const fetchMock = mockFetch(errorResponse(400, "Invalid request"));

    const client = new HTTPClient({ apiKey: "key", fetch: fetchMock, maxRetries: 0 });

    try {
      await client.request("POST", "/test", {});
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestError);
      expect((error as BadRequestError).status).toBe(400);
      expect((error as BadRequestError).message).toContain("Invalid request");
    }
  });

  it("throws RateLimitError for 429", async () => {
    const fetchMock = mockFetch(
      new Response(JSON.stringify({ error: { message: "Rate limit", type: "error", code: "429" } }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "5" },
      }),
    );

    const client = new HTTPClient({ apiKey: "key", fetch: fetchMock, maxRetries: 0 });

    try {
      await client.request("POST", "/test", {});
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(RateLimitError);
      expect((error as RateLimitError).retryAfter).toBe(5);
    }
  });

  it("retries on transient errors", async () => {
    let callCount = 0;
    const fetchMock = mockFetch(async () => {
      callCount++;
      if (callCount < 3) {
        return errorResponse(500, "Server error");
      }
      return jsonResponse({ success: true });
    });

    const client = new HTTPClient({ apiKey: "key", fetch: fetchMock, maxRetries: 3 });
    const result = await client.requestJSON("GET", "/test");

    expect(result).toEqual({ success: true });
    expect(callCount).toBe(3);
  });

  it("gives up after max retries", async () => {
    const fetchMock = mockFetch(errorResponse(503, "Overloaded"));

    const client = new HTTPClient({ apiKey: "key", fetch: fetchMock, maxRetries: 2 });

    try {
      await client.request("GET", "/test");
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(MiMoError);
      expect((error as MiMoError).status).toBe(503);
    }

    // Initial + 2 retries = 3 calls
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry non-transient errors", async () => {
    const fetchMock = mockFetch(errorResponse(401, "Unauthorized"));

    const client = new HTTPClient({ apiKey: "key", fetch: fetchMock, maxRetries: 3 });

    try {
      await client.request("GET", "/test");
      expect.fail("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(MiMoError);
    }

    // Only 1 call — no retries for auth errors
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("isRetryable", () => {
  it("returns true for transient errors", () => {
    expect(isRetryable(new RateLimitError({}))).toBe(true);
    expect(isRetryable(new InternalServerError({}))).toBe(true);
    expect(isRetryable(new NetworkError("timeout"))).toBe(true);
  });

  it("returns false for non-transient errors", () => {
    expect(isRetryable(new BadRequestError({}))).toBe(false);
    expect(isRetryable(new MiMoError("err", 401))).toBe(false);
    expect(isRetryable(new Error("random"))).toBe(false);
  });
});

describe("Error classes", () => {
  it("BadRequestError has correct properties", () => {
    const err = new BadRequestError({ "x-request-id": "req-123" }, { message: "Bad", type: "error", code: "400" });
    expect(err.name).toBe("BadRequestError");
    expect(err.status).toBe(400);
    expect(err.message).toBe("Bad");
    expect(err.requestId).toBe("req-123");
  });

  it("RateLimitError parses retry-after", () => {
    const err = new RateLimitError({ "retry-after": "30" });
    expect(err.retryAfter).toBe(30);
  });

  it("NetworkError has status 0", () => {
    const err = new NetworkError("connection refused");
    expect(err.status).toBe(0);
    expect(err.name).toBe("NetworkError");
  });
});
