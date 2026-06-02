import { describe, it, expect, vi } from "vitest";
import { MiMo } from "../src/index.js";

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

function mockFetch(body: unknown) {
  return vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  ) as unknown as typeof globalThis.fetch;
}

const CONFIG = { apiKey: "test-key", maxRetries: 0 };

// ──────────────────────────────────────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────────────────────────────────────

describe("MiMo.checkUsage()", () => {
  it("returns ok and usage from a minimal request", async () => {
    const fetchMock = mockFetch({
      id: "u-1",
      object: "chat.completion",
      created: 0,
      model: "mimo-v2.5-pro",
      choices: [{ index: 0, message: { role: "assistant", content: "Hi", tool_calls: null }, finish_reason: "stop" }],
      usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
    });

    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });
    const result = await mimo.checkUsage();

    expect(result.ok).toBe(true);
    expect(result.model).toBe("mimo-v2.5-pro");
    expect(result.usage.prompt_tokens).toBe(5);
    expect(result.usage.completion_tokens).toBe(1);
    expect(result.usage.total_tokens).toBe(6);
  });

  it("sends a minimal prompt with max_completion_tokens=1", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = mockFetch({
      id: "u-2",
      object: "chat.completion",
      created: 0,
      model: "mimo-v2-flash",
      choices: [{ index: 0, message: { role: "assistant", content: "H", tool_calls: null }, finish_reason: "stop" }],
      usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
    });

    // Wrap to capture body
    const capturingFetch = async (url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return (fetchMock as (u: string | URL | Request, i?: RequestInit) => Promise<Response>)(url, init);
    };

    const mimo = new MiMo({ ...CONFIG, fetch: capturingFetch as unknown as typeof globalThis.fetch });
    await mimo.checkUsage("mimo-v2-flash");

    expect(capturedBody.messages).toEqual([{ role: "user", content: "hi" }]);
    expect(capturedBody.max_completion_tokens).toBe(1);
    expect(capturedBody.model).toBe("mimo-v2-flash");
  });

  it("returns default usage when response has null usage", async () => {
    const fetchMock = mockFetch({
      id: "u-3",
      object: "chat.completion",
      created: 0,
      model: "mimo-v2.5-pro",
      choices: [{ index: 0, message: { role: "assistant", content: "H", tool_calls: null }, finish_reason: "stop" }],
      usage: null,
    });

    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });
    const result = await mimo.checkUsage();

    expect(result.ok).toBe(true);
    expect(result.usage.prompt_tokens).toBe(0);
    expect(result.usage.completion_tokens).toBe(0);
  });
});

describe("MiMo.limits()", () => {
  it("returns rate limits", () => {
    const mimo = new MiMo({ ...CONFIG });
    const limits = mimo.limits();

    expect(limits.rpm).toBe(100);
    expect(limits.tpm).toBe(10_000_000);
  });

  it("includes all models", () => {
    const mimo = new MiMo({ ...CONFIG });
    const limits = mimo.limits();

    expect(Object.keys(limits.models)).toEqual([
      "mimo-v2.5-pro",
      "mimo-v2.5",
      "mimo-v2-flash",
      "mimo-v2.5-tts",
      "mimo-v2.5-tts-voiceclone",
      "mimo-v2.5-tts-voicedesign",
      "mimo-v2-tts",
    ]);
  });

  it("has correct capabilities for mimo-v2.5 (multimodal)", () => {
    const mimo = new MiMo({ ...CONFIG });
    const info = mimo.limits().models["mimo-v2.5"];

    expect(info.contextLength).toBe(1_000_000);
    expect(info.maxOutput).toBe(131_072);
    expect(info.capabilities).toContain("image");
    expect(info.capabilities).toContain("video");
    expect(info.capabilities).toContain("audio");
    expect(info.capabilities).toContain("thinking");
  });

  it("has correct capabilities for mimo-v2.5-pro (reasoning)", () => {
    const mimo = new MiMo({ ...CONFIG });
    const info = mimo.limits().models["mimo-v2.5-pro"];

    expect(info.contextLength).toBe(1_000_000);
    expect(info.capabilities).toContain("thinking");
    expect(info.capabilities).not.toContain("image");
  });

  it("has correct capabilities for TTS models", () => {
    const mimo = new MiMo({ ...CONFIG });
    const limits = mimo.limits();

    expect(limits.models["mimo-v2.5-tts"].capabilities).toContain("built-in-voices");
    expect(limits.models["mimo-v2.5-tts-voiceclone"].capabilities).toContain("voice-cloning");
    expect(limits.models["mimo-v2.5-tts-voicedesign"].capabilities).toContain("voice-design");
  });

  it("mimo-v2-flash has smaller context", () => {
    const mimo = new MiMo({ ...CONFIG });
    const info = mimo.limits().models["mimo-v2-flash"];

    expect(info.contextLength).toBe(256_000);
    expect(info.maxOutput).toBe(65_536);
  });
});
