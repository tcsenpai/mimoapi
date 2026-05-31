import { describe, it, expect, vi } from "vitest";
import { MiMoMessages } from "../src/anthropic.js";
import type { Anthropic } from "../src/types.js";

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

function mockFetchSequence(...responses: (Response | ((...args: unknown[]) => Promise<Response>))[]) {
  let i = 0;
  return vi.fn(async (...args: unknown[]) => {
    const r = responses[i++] ?? responses[responses.length - 1];
    return typeof r === "function" ? r(...args) : Promise.resolve(r);
  }) as unknown as typeof globalThis.fetch;
}

function jsonMessage(body: Partial<Anthropic.Message>, status = 200) {
  const full: Anthropic.Message = {
    id: "msg-test",
    type: "message",
    role: "assistant",
    model: "mimo-v2.5-pro",
    stop_reason: "end_turn",
    content: [],
    usage: { input_tokens: 10, output_tokens: 20 },
    ...body,
  };
  return new Response(JSON.stringify(full), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function errorResponse(status: number, message: string) {
  return new Response(
    JSON.stringify({ error: { message, type: "error", code: String(status) } }),
    { status, headers: { "content-type": "application/json" } },
  );
}

function anthropicSseStream(events: Anthropic.StreamEvent[]): Response {
  const parts = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("") + "\n";
  const bytes = new TextEncoder().encode(parts);

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

const CONFIG = { apiKey: "test-key", maxRetries: 0 };

// ──────────────────────────────────────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────────────────────────────────────

describe("MiMoMessages", () => {
  // ─── Non-streaming ─────────────────────────────────────────────────────

  describe("create (non-streaming)", () => {
    it("sends correct request body", async () => {
      let capturedBody: Record<string, unknown> = {};
      const fetchMock = mockFetchSequence(async (_url, init) => {
        capturedBody = JSON.parse(init!.body as string);
        return jsonMessage({ content: [{ type: "text", text: "Hi!" }] });
      });

      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });
      await messages.create({
        model: "mimo-v2.5-pro",
        max_tokens: 1024,
        system: "You are helpful.",
        messages: [{ role: "user", content: "Hello" }],
        temperature: 0.7,
      });

      expect(capturedBody.model).toBe("mimo-v2.5-pro");
      expect(capturedBody.max_tokens).toBe(1024);
      expect(capturedBody.system).toBe("You are helpful.");
      expect(capturedBody.stream).toBe(false);
      expect(capturedBody.temperature).toBe(0.7);
    });

    it("returns parsed message", async () => {
      const msg = jsonMessage({
        id: "msg-abc",
        model: "mimo-v2.5",
        stop_reason: "end_turn",
        content: [
          { type: "text", text: "Hello there!" },
        ],
        usage: { input_tokens: 5, output_tokens: 3 },
      });
      const fetchMock = mockFetchSequence(msg);

      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });
      const result = await messages.create({
        max_tokens: 100,
        messages: [{ role: "user", content: "Hi" }],
      });

      expect(result.id).toBe("msg-abc");
      expect(result.stop_reason).toBe("end_turn");
      expect(result.content).toHaveLength(1);
      expect(result.content[0].type).toBe("text");
      if (result.content[0].type === "text") {
        expect(result.content[0].text).toBe("Hello there!");
      }
    });

    it("handles tool_use content blocks", async () => {
      const msg = jsonMessage({
        stop_reason: "tool_use",
        content: [
          { type: "text", text: "Let me check the weather." },
          { type: "tool_use", id: "tu_1", name: "get_weather", input: { city: "Tokyo" } },
        ],
      });
      const fetchMock = mockFetchSequence(msg);

      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });
      const result = await messages.create({
        max_tokens: 100,
        messages: [{ role: "user", content: "Weather in Tokyo?" }],
      });

      expect(result.stop_reason).toBe("tool_use");
      expect(result.content).toHaveLength(2);
      expect(result.content[1].type).toBe("tool_use");
      if (result.content[1].type === "tool_use") {
        expect(result.content[1].name).toBe("get_weather");
        expect(result.content[1].input.city).toBe("Tokyo");
      }
    });

    it("propagates API errors", async () => {
      const fetchMock = mockFetchSequence(errorResponse(402, "Insufficient balance"));

      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });
      await expect(
        messages.create({ max_tokens: 100, messages: [{ role: "user", content: "Hi" }] }),
      ).rejects.toThrow("Insufficient balance");
    });
  });

  // ─── Streaming ─────────────────────────────────────────────────────────

  describe("createStream", () => {
    it("yields parsed events from SSE", async () => {
      const events: Anthropic.StreamEvent[] = [
        {
          type: "message_start",
          message: {
            id: "msg-s1", type: "message", role: "assistant", model: "mimo-v2.5-pro",
            stop_reason: null, content: [], usage: { input_tokens: 5, output_tokens: 0 },
          },
        },
        {
          type: "content_block_start",
          index: 0,
          content_block: { type: "text", text: "" },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: "Hello " },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: "world!" },
        },
        { type: "content_block_stop", index: 0 },
        {
          type: "message_delta",
          delta: { stop_reason: "end_turn" },
          usage: { input_tokens: 5, output_tokens: 2 },
        },
        { type: "message_stop" },
      ];

      const fetchMock = mockFetchSequence(anthropicSseStream(events));
      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });

      const stream = await messages.createStream({
        max_tokens: 100,
        messages: [{ role: "user", content: "Hi" }],
      });

      const received: Anthropic.StreamEvent[] = [];
      for await (const event of stream) received.push(event);

      expect(received).toHaveLength(7);
      expect(received[0].type).toBe("message_start");
      expect(received[1].type).toBe("content_block_start");
      expect(received[2].type).toBe("content_block_delta");
      expect(received[3].type).toBe("content_block_delta");
    });

    it("handles thinking delta events", async () => {
      const events: Anthropic.StreamEvent[] = [
        {
          type: "message_start",
          message: {
            id: "msg-th1", type: "message", role: "assistant", model: "mimo-v2.5-pro",
            stop_reason: null, content: [], usage: { input_tokens: 5, output_tokens: 0 },
          },
        },
        {
          type: "content_block_start",
          index: 0,
          content_block: { type: "thinking", thinking: "" },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "thinking_delta", thinking: "Let me reason..." },
        },
        { type: "content_block_stop", index: 0 },
        {
          type: "content_block_start",
          index: 1,
          content_block: { type: "text", text: "" },
        },
        {
          type: "content_block_delta",
          index: 1,
          delta: { type: "text_delta", text: "The answer is 42." },
        },
        { type: "content_block_stop", index: 1 },
        {
          type: "message_delta",
          delta: { stop_reason: "end_turn" },
        },
        { type: "message_stop" },
      ];

      const fetchMock = mockFetchSequence(anthropicSseStream(events));
      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });

      const stream = await messages.createStream({
        max_tokens: 100,
        messages: [{ role: "user", content: "Solve" }],
      });

      const received: Anthropic.StreamEvent[] = [];
      for await (const event of stream) received.push(event);

      // Find thinking delta
      const thinkingDeltas = received.filter(
        (e): e is { type: "content_block_delta"; index: number; delta: { type: "thinking_delta"; thinking: string } } =>
          e.type === "content_block_delta" && "delta" in e && e.delta.type === "thinking_delta",
      );
      expect(thinkingDeltas).toHaveLength(1);
      expect(thinkingDeltas[0].delta.thinking).toBe("Let me reason...");
    });
  });

  // ─── createStreamAndCollect ────────────────────────────────────────────

  describe("createStreamAndCollect", () => {
    it("assembles text content from events", async () => {
      const events: Anthropic.StreamEvent[] = [
        {
          type: "message_start",
          message: {
            id: "msg-col1", type: "message", role: "assistant", model: "mimo-v2.5",
            stop_reason: null, content: [], usage: { input_tokens: 10, output_tokens: 0 },
          },
        },
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello " } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "friend!" } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { input_tokens: 10, output_tokens: 3 } },
        { type: "message_stop" },
      ];

      const fetchMock = mockFetchSequence(anthropicSseStream(events));
      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });

      const result = await messages.createStreamAndCollect({
        max_tokens: 100,
        messages: [{ role: "user", content: "Hi" }],
      });

      expect(result.id).toBe("msg-col1");
      expect(result.role).toBe("assistant");
      expect(result.stop_reason).toBe("end_turn");
      expect(result.content).toHaveLength(1);
      expect(result.content[0].type).toBe("text");
      if (result.content[0].type === "text") {
        expect(result.content[0].text).toBe("Hello friend!");
      }
      expect(result.usage.output_tokens).toBe(3);
    });

    it("assembles thinking + text from events", async () => {
      const events: Anthropic.StreamEvent[] = [
        {
          type: "message_start",
          message: {
            id: "msg-col2", type: "message", role: "assistant", model: "mimo-v2.5-pro",
            stop_reason: null, content: [], usage: { input_tokens: 10, output_tokens: 0 },
          },
        },
        { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Step 1: " } },
        { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "analyze inputs" } },
        { type: "content_block_stop", index: 0 },
        { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Here is the result." } },
        { type: "content_block_stop", index: 1 },
        { type: "message_delta", delta: { stop_reason: "end_turn" } },
        { type: "message_stop" },
      ];

      const fetchMock = mockFetchSequence(anthropicSseStream(events));
      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });

      const result = await messages.createStreamAndCollect({
        max_tokens: 100,
        messages: [{ role: "user", content: "Solve" }],
      });

      expect(result.content).toHaveLength(2);
      expect(result.content[0].type).toBe("thinking");
      if (result.content[0].type === "thinking") {
        expect(result.content[0].thinking).toBe("Step 1: analyze inputs");
      }
      expect(result.content[1].type).toBe("text");
      if (result.content[1].type === "text") {
        expect(result.content[1].text).toBe("Here is the result.");
      }
    });

    it("assembles tool_use from events", async () => {
      const events: Anthropic.StreamEvent[] = [
        {
          type: "message_start",
          message: {
            id: "msg-col3", type: "message", role: "assistant", model: "mimo-v2.5-pro",
            stop_reason: null, content: [], usage: { input_tokens: 10, output_tokens: 0 },
          },
        },
        { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "get_weather", input: {} } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"city":' } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: ' "Tokyo"}' } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "tool_use" } },
        { type: "message_stop" },
      ];

      const fetchMock = mockFetchSequence(anthropicSseStream(events));
      const messages = new MiMoMessages({ ...CONFIG, fetch: fetchMock });

      const result = await messages.createStreamAndCollect({
        max_tokens: 100,
        messages: [{ role: "user", content: "Weather?" }],
      });

      expect(result.stop_reason).toBe("tool_use");
      expect(result.content).toHaveLength(1);
      expect(result.content[0].type).toBe("tool_use");
      if (result.content[0].type === "tool_use") {
        expect(result.content[0].name).toBe("get_weather");
      }
    });
  });
});
