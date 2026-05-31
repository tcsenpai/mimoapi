import { describe, it, expect, vi } from "vitest";
import { MiMoChatCompletions } from "../src/openai.js";
import type { ChatCompletion, ChatCompletionChunk } from "../src/types.js";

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

function jsonCompletion(body: Partial<ChatCompletion>, status = 200) {
  const full: ChatCompletion = {
    id: "test-id",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "mimo-v2.5-pro",
    choices: [],
    usage: null,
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

function sseStream(chunks: ChatCompletionChunk[]): Response {
  const encoder = new TextDecoder();
  const parts = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  const bytes = new TextEncoder().encode(parts);

  const stream = new ReadableStream({
    start(controller) {
      // Send in small pieces to test buffering
      const mid = Math.floor(bytes.length / 2);
      controller.enqueue(bytes.slice(0, mid));
      controller.enqueue(bytes.slice(mid));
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

describe("MiMoChatCompletions", () => {
  // ─── Non-streaming ─────────────────────────────────────────────────────

  describe("create (non-streaming)", () => {
    it("sends correct request body", async () => {
      let capturedBody: Record<string, unknown> = {};
      const fetchMock = mockFetchSequence(async (_url, init) => {
        capturedBody = JSON.parse(init!.body as string);
        return jsonCompletion({
          choices: [{ index: 0, message: { role: "assistant", content: "Hello!" }, finish_reason: "stop" }],
        });
      });

      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });
      await chat.create({
        model: "mimo-v2.5-pro",
        messages: [{ role: "user", content: "Hi" }],
        temperature: 0.5,
        top_p: 0.9,
        max_completion_tokens: 100,
      });

      expect(capturedBody.model).toBe("mimo-v2.5-pro");
      expect(capturedBody.stream).toBe(false);
      expect(capturedBody.temperature).toBe(0.5);
      expect(capturedBody.top_p).toBe(0.9);
      expect(capturedBody.max_completion_tokens).toBe(100);
    });

    it("uses default model from config", async () => {
      let capturedBody: Record<string, unknown> = {};
      const fetchMock = mockFetchSequence(async (_url, init) => {
        capturedBody = JSON.parse(init!.body as string);
        return jsonCompletion({ choices: [] });
      });

      const chat = new MiMoChatCompletions({ ...CONFIG, model: "mimo-v2-flash", fetch: fetchMock });
      await chat.create({ messages: [{ role: "user", content: "Hi" }] });

      expect(capturedBody.model).toBe("mimo-v2-flash");
    });

    it("returns parsed completion", async () => {
      const completion = jsonCompletion({
        id: "abc-123",
        model: "mimo-v2.5-pro",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: "Hello! How can I help?",
              reasoning_content: "The user said hello.",
              tool_calls: null,
            },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      });
      const fetchMock = mockFetchSequence(completion);

      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });
      const result = await chat.create({ messages: [{ role: "user", content: "Hi" }] });

      expect(result.id).toBe("abc-123");
      expect(result.choices[0].message.content).toBe("Hello! How can I help?");
      expect(result.choices[0].message.reasoning_content).toBe("The user said hello.");
      expect(result.usage?.total_tokens).toBe(15);
    });

    it("propagates API errors", async () => {
      const fetchMock = mockFetchSequence(errorResponse(401, "Invalid API key"));

      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });
      await expect(chat.create({ messages: [{ role: "user", content: "Hi" }] })).rejects.toThrow("Invalid API key");
    });
  });

  // ─── Streaming ─────────────────────────────────────────────────────────

  describe("createStream", () => {
    it("yields parsed chunks from SSE", async () => {
      const chunks: ChatCompletionChunk[] = [
        {
          id: "stream-1",
          object: "chat.completion.chunk",
          created: 1000,
          model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "stream-1",
          object: "chat.completion.chunk",
          created: 1000,
          model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { content: "Hello" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "stream-1",
          object: "chat.completion.chunk",
          created: 1000,
          model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { content: " world!" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
        },
      ];

      const fetchMock = mockFetchSequence(sseStream(chunks));
      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

      const stream = await chat.createStream({ messages: [{ role: "user", content: "Hi" }] });
      const received: ChatCompletionChunk[] = [];
      for await (const chunk of stream) {
        received.push(chunk);
      }

      expect(received).toHaveLength(3);
      expect(received[0].choices[0].delta.role).toBe("assistant");
      expect(received[1].choices[0].delta.content).toBe("Hello");
      expect(received[2].choices[0].delta.content).toBe(" world!");
      expect(received[2].choices[0].finish_reason).toBe("stop");
    });

    it("handles reasoning_content in stream", async () => {
      const chunks: ChatCompletionChunk[] = [
        {
          id: "r-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { reasoning_content: "Thinking..." }, finish_reason: null }],
          usage: null,
        },
        {
          id: "r-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { content: "The answer is 42." }, finish_reason: "stop" }],
          usage: null,
        },
      ];

      const fetchMock = mockFetchSequence(sseStream(chunks));
      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

      const stream = await chat.createStream({ messages: [{ role: "user", content: "Solve it" }] });
      const received: ChatCompletionChunk[] = [];
      for await (const chunk of stream) received.push(chunk);

      expect(received[0].choices[0].delta.reasoning_content).toBe("Thinking...");
      expect(received[1].choices[0].delta.content).toBe("The answer is 42.");
    });

    it("sends stream: true in request body", async () => {
      let capturedBody: Record<string, unknown> = {};
      const fetchMock = mockFetchSequence(async (_url, init) => {
        capturedBody = JSON.parse(init!.body as string);
        return sseStream([]);
      });

      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });
      const stream = await chat.createStream({ messages: [{ role: "user", content: "Hi" }] });
      // Consume stream
      for await (const _ of stream) { /* noop */ }

      expect(capturedBody.stream).toBe(true);
    });
  });

  // ─── createStreamAndCollect ────────────────────────────────────────────

  describe("createStreamAndCollect", () => {
    it("assembles content from chunks", async () => {
      const chunks: ChatCompletionChunk[] = [
        {
          id: "c-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { role: "assistant", content: "Hello" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "c-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { content: " world" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "c-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { content: "!" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
        },
      ];

      const fetchMock = mockFetchSequence(sseStream(chunks));
      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

      const result = await chat.createStreamAndCollect({
        messages: [{ role: "user", content: "Hi" }],
      });

      expect(result.choices[0].message.content).toBe("Hello world!");
      expect(result.choices[0].message.role).toBe("assistant");
      expect(result.choices[0].finish_reason).toBe("stop");
      expect(result.chunks).toHaveLength(3);
    });

    it("assembles reasoning + content from chunks", async () => {
      const chunks: ChatCompletionChunk[] = [
        {
          id: "rc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { role: "assistant", reasoning_content: "Let me think" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "rc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { reasoning_content: " step by step" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "rc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { content: "The answer is 42." }, finish_reason: "stop" }],
          usage: null,
        },
      ];

      const fetchMock = mockFetchSequence(sseStream(chunks));
      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

      const result = await chat.createStreamAndCollect({
        messages: [{ role: "user", content: "Solve" }],
      });

      expect(result.choices[0].message.reasoning_content).toBe("Let me think step by step");
      expect(result.choices[0].message.content).toBe("The answer is 42.");
    });

    it("assembles tool_calls from chunks", async () => {
      const chunks: ChatCompletionChunk[] = [
        {
          id: "tc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }],
          usage: null,
        },
        {
          id: "tc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "get_weather", arguments: "" } }] }, finish_reason: null }],
          usage: null,
        },
        {
          id: "tc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: "", arguments: '{"city":"' } }] }, finish_reason: null }],
          usage: null,
        },
        {
          id: "tc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: "", arguments: 'Tokyo"}' } }] }, finish_reason: null }],
          usage: null,
        },
        {
          id: "tc-1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
          choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
          usage: null,
        },
      ];

      const fetchMock = mockFetchSequence(sseStream(chunks));
      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

      const result = await chat.createStreamAndCollect({
        messages: [{ role: "user", content: "Weather in Tokyo?" }],
      });

      expect(result.choices[0].message.tool_calls).toHaveLength(1);
      expect(result.choices[0].message.tool_calls![0].id).toBe("call_1");
      expect(result.choices[0].message.tool_calls![0].function.name).toBe("get_weather");
      expect(result.choices[0].message.tool_calls![0].function.arguments).toBe('{"city":"Tokyo"}');
      expect(result.choices[0].finish_reason).toBe("tool_calls");
    });
  });
});
