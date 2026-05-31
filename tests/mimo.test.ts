import { describe, it, expect, vi } from "vitest";
import { MiMo } from "../src/index.js";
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

function textCompletion(content: string, extra: Partial<ChatCompletion> = {}) {
  return new Response(
    JSON.stringify({
      id: "test-id",
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: "mimo-v2.5-pro",
      choices: [{ index: 0, message: { role: "assistant", content, reasoning_content: null, tool_calls: null }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      ...extra,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function toolCallCompletion(toolCalls: { id: string; name: string; arguments: string }[]) {
  return new Response(
    JSON.stringify({
      id: "tc-id",
      object: "chat.completion",
      created: 0,
      model: "mimo-v2.5-pro",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: null,
            reasoning_content: null,
            tool_calls: toolCalls.map((tc) => ({
              id: tc.id,
              type: "function",
              function: { name: tc.name, arguments: tc.arguments },
            })),
          },
          finish_reason: "tool_calls",
        },
      ],
      usage: null,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function errorResponse(status: number, message: string) {
  return new Response(
    JSON.stringify({ error: { message, type: "error", code: String(status) } }),
    { status, headers: { "content-type": "application/json" } },
  );
}

function sseStream(chunks: ChatCompletionChunk[]) {
  const parts = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  const bytes = new TextEncoder().encode(parts);
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(bytes); controller.close(); },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
}

const CONFIG = { apiKey: "test-key", maxRetries: 0 };

// ──────────────────────────────────────────────────────────────────────────────
// MiMo.chat()
// ──────────────────────────────────────────────────────────────────────────────

describe("MiMo.chat()", () => {
  it("sends string message and returns text", async () => {
    const fetchMock = mockFetchSequence(textCompletion("Hello there!"));
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const result = await mimo.chat("Hi");

    expect(result).toBe("Hello there!");
  });

  it("prepends system message when provided", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = mockFetchSequence(async (_url, init) => {
      capturedBody = JSON.parse(init!.body as string);
      return textCompletion("OK");
    });
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    await mimo.chat("Hello", { system: "You are a pirate." });

    const messages = capturedBody.messages as { role: string; content: string }[];
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toBe("You are a pirate.");
    expect(messages[1].role).toBe("user");
    expect(messages[1].content).toBe("Hello");
  });

  it("passes model and options through", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = mockFetchSequence(async (_url, init) => {
      capturedBody = JSON.parse(init!.body as string);
      return textCompletion("OK");
    });
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    await mimo.chat("Hello", {
      model: "mimo-v2-flash",
      temperature: 0.3,
      topP: 0.8,
      maxTokens: 500,
    });

    expect(capturedBody.model).toBe("mimo-v2-flash");
    expect(capturedBody.temperature).toBe(0.3);
    expect(capturedBody.top_p).toBe(0.8);
    expect(capturedBody.max_completion_tokens).toBe(500);
  });

  it("passes thinking config through", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = mockFetchSequence(async (_url, init) => {
      capturedBody = JSON.parse(init!.body as string);
      return textCompletion("OK", {
        choices: [{
          index: 0,
          message: { role: "assistant", content: "OK", reasoning_content: "I thought about it.", tool_calls: null },
          finish_reason: "stop",
        }],
      });
    });
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    await mimo.chat("Think about this", { thinking: { type: "enabled" } });

    expect(capturedBody.thinking).toEqual({ type: "enabled" });
  });

  it("accepts message array", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = mockFetchSequence(async (_url, init) => {
      capturedBody = JSON.parse(init!.body as string);
      return textCompletion("OK");
    });
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    await mimo.chat([
      { role: "system", content: "Be helpful." },
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi!" },
      { role: "user", content: "How are you?" },
    ]);

    const messages = capturedBody.messages as { role: string }[];
    expect(messages).toHaveLength(4);
    expect(messages[0].role).toBe("system");
    expect(messages[3].content).toBe("How are you?");
  });

  it("returns empty string on empty choices", async () => {
    const fetchMock = mockFetchSequence(textCompletion("", {
      choices: [],
    }));
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const result = await mimo.chat("Hello");
    expect(result).toBe("");
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// MiMo.chatStream()
// ──────────────────────────────────────────────────────────────────────────────

describe("MiMo.chatStream()", () => {
  it("yields content tokens", async () => {
    const chunks: ChatCompletionChunk[] = [
      { id: "s1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { role: "assistant", content: "Hello" }, finish_reason: null }], usage: null },
      { id: "s1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { content: " world" }, finish_reason: null }], usage: null },
      { id: "s1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { content: "!" }, finish_reason: "stop" }], usage: null },
    ];

    const fetchMock = mockFetchSequence(sseStream(chunks));
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const tokens: string[] = [];
    for await (const token of mimo.chatStream("Hi")) tokens.push(token);

    expect(tokens).toEqual(["Hello", " world", "!"]);
  });

  it("skips chunks without content", async () => {
    const chunks: ChatCompletionChunk[] = [
      { id: "s2", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }], usage: null },
      { id: "s2", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { content: "Hi" }, finish_reason: null }], usage: null },
      { id: "s2", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [], usage: null },
      { id: "s2", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: null },
    ];

    const fetchMock = mockFetchSequence(sseStream(chunks));
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const tokens: string[] = [];
    for await (const token of mimo.chatStream("Hi")) tokens.push(token);

    expect(tokens).toEqual(["Hi"]);
  });

  it("passes system message and options", async () => {
    let capturedBody: Record<string, unknown> = {};
    const chunks: ChatCompletionChunk[] = [
      { id: "s3", object: "chat.completion.chunk", created: 1000, model: "mimo-v2-flash",
        choices: [{ index: 0, delta: { content: "OK" }, finish_reason: "stop" }], usage: null },
    ];

    const fetchMock = mockFetchSequence(async (_url, init) => {
      capturedBody = JSON.parse(init!.body as string);
      return sseStream(chunks);
    });
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const tokens: string[] = [];
    for await (const token of mimo.chatStream("Hi", { system: "Be brief.", model: "mimo-v2-flash" })) {
      tokens.push(token);
    }

    expect(tokens).toEqual(["OK"]);
    expect(capturedBody.model).toBe("mimo-v2-flash");
    const messages = capturedBody.messages as { role: string }[];
    expect(messages[0].role).toBe("system");
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// MiMo.chatStreamWithReasoning()
// ──────────────────────────────────────────────────────────────────────────────

describe("MiMo.chatStreamWithReasoning()", () => {
  it("yields reasoning and content as separate typed parts", async () => {
    const chunks: ChatCompletionChunk[] = [
      { id: "r1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { role: "assistant", reasoning_content: "Step 1" }, finish_reason: null }], usage: null },
      { id: "r1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { reasoning_content: ": think" }, finish_reason: null }], usage: null },
      { id: "r1", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { content: "Answer: 42" }, finish_reason: "stop" }], usage: null },
    ];

    const fetchMock = mockFetchSequence(sseStream(chunks));
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const parts: { type: string; text: string }[] = [];
    for await (const part of mimo.chatStreamWithReasoning("Solve")) parts.push(part);

    expect(parts).toEqual([
      { type: "reasoning", text: "Step 1" },
      { type: "reasoning", text: ": think" },
      { type: "content", text: "Answer: 42" },
    ]);
  });

  it("defaults to thinking enabled", async () => {
    let capturedBody: Record<string, unknown> = {};
    const chunks: ChatCompletionChunk[] = [
      { id: "r2", object: "chat.completion.chunk", created: 1000, model: "mimo-v2.5-pro",
        choices: [{ index: 0, delta: { content: "Done" }, finish_reason: "stop" }], usage: null },
    ];

    const fetchMock = mockFetchSequence(async (_url, init) => {
      capturedBody = JSON.parse(init!.body as string);
      return sseStream(chunks);
    });
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    for await (const _ of mimo.chatStreamWithReasoning("Think")) { /* noop */ }

    expect(capturedBody.thinking).toEqual({ type: "enabled" });
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// MiMo.chatWithTools()
// ──────────────────────────────────────────────────────────────────────────────

describe("MiMo.chatWithTools()", () => {
  const tools = [
    {
      type: "function" as const,
      function: {
        name: "get_weather",
        description: "Get weather for a city",
        parameters: {
          type: "object" as const,
          properties: { city: { type: "string" } },
          required: ["city"],
        },
      },
    },
  ];

  it("executes tool call and returns final answer", async () => {
    const fetchMock = mockFetchSequence(
      // First call: model wants to call a tool
      toolCallCompletion([{ id: "call_1", name: "get_weather", arguments: '{"city":"Tokyo"}' }]),
      // Second call: model gives final answer
      textCompletion("The weather in Tokyo is 22°C and sunny."),
    );
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const executeTool = vi.fn(async (call: { function: { name: string; arguments: string } }) => {
      expect(call.function.name).toBe("get_weather");
      return JSON.stringify({ city: "Tokyo", temp: "22°C", condition: "Sunny" });
    });

    const result = await mimo.chatWithTools(
      [{ role: "user", content: "Weather in Tokyo?" }],
      tools,
      executeTool,
    );

    expect(result).toBe("The weather in Tokyo is 22°C and sunny.");
    expect(executeTool).toHaveBeenCalledTimes(1);

    // Verify the tool result was passed back
    const calls = (fetchMock as ReturnType<typeof vi.fn>).mock.calls;
    const secondCallBody = JSON.parse(calls[1][1].body as string);
    const messages = secondCallBody.messages as { role: string }[];
    expect(messages[messages.length - 1].role).toBe("tool");
    expect(messages[messages.length - 1].tool_call_id).toBe("call_1");
  });

  it("handles multiple sequential tool calls", async () => {
    const fetchMock = mockFetchSequence(
      // First: call get_weather for Tokyo
      toolCallCompletion([{ id: "call_1", name: "get_weather", arguments: '{"city":"Tokyo"}' }]),
      // Second: call get_weather for London
      toolCallCompletion([{ id: "call_2", name: "get_weather", arguments: '{"city":"London"}' }]),
      // Third: final answer
      textCompletion("Tokyo is 22°C, London is 15°C."),
    );
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const executeTool = vi.fn(async (call: { function: { name: string; arguments: string } }) => {
      const { city } = JSON.parse(call.function.arguments);
      if (city === "Tokyo") return JSON.stringify({ temp: "22°C" });
      return JSON.stringify({ temp: "15°C" });
    });

    const result = await mimo.chatWithTools(
      [{ role: "user", content: "Compare Tokyo and London weather" }],
      tools,
      executeTool,
    );

    expect(result).toBe("Tokyo is 22°C, London is 15°C.");
    expect(executeTool).toHaveBeenCalledTimes(2);
  });

  it("passes tool execution errors back to the model", async () => {
    const fetchMock = mockFetchSequence(
      toolCallCompletion([{ id: "call_err", name: "get_weather", arguments: '{}' }]),
      textCompletion("I couldn't get the weather."),
    );
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const result = await mimo.chatWithTools(
      [{ role: "user", content: "Weather?" }],
      tools,
      async () => { throw new Error("API timeout"); },
    );

    expect(result).toBe("I couldn't get the weather.");

    // Verify error was passed as tool result
    const calls = (fetchMock as ReturnType<typeof vi.fn>).mock.calls;
    const secondCallBody = JSON.parse(calls[1][1].body as string);
    const messages = secondCallBody.messages as { role: string; content: string }[];
    expect(messages[messages.length - 1].role).toBe("tool");
    expect(messages[messages.length - 1].content).toContain("API timeout");
  });

  it("returns directly when model doesn't call tools", async () => {
    const fetchMock = mockFetchSequence(
      textCompletion("I don't need tools for this, hello!"),
    );
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    const executeTool = vi.fn();
    const result = await mimo.chatWithTools(
      [{ role: "user", content: "Say hello" }],
      tools,
      executeTool,
    );

    expect(result).toBe("I don't need tools for this, hello!");
    expect(executeTool).not.toHaveBeenCalled();
  });

  it("respects maxIterations", async () => {
    // Always return tool calls — should stop after maxIterations
    const fetchMock = mockFetchSequence(
      ...Array.from({ length: 11 }, () =>
        toolCallCompletion([{ id: "call_loop", name: "get_weather", arguments: '{"city":"X"}' }])),
    );
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    await expect(
      mimo.chatWithTools(
        [{ role: "user", content: "Loop forever" }],
        tools,
        async () => "ok",
        { maxIterations: 3 },
      ),
    ).rejects.toThrow("exceeded 3 iterations");
  });

  it("preserves reasoning_content in tool call messages", async () => {
    // First response has reasoning + tool call
    const toolCallWithReasoning = new Response(
      JSON.stringify({
        id: "tc-r",
        object: "chat.completion",
        created: 0,
        model: "mimo-v2.5-pro",
        choices: [{
          index: 0,
          message: {
            role: "assistant",
            content: null,
            reasoning_content: "I need to check the weather.",
            tool_calls: [{ id: "c1", type: "function", function: { name: "get_weather", arguments: '{"city":"NYC"}' } }],
          },
          finish_reason: "tool_calls",
        }],
        usage: null,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

    const fetchMock = mockFetchSequence(toolCallWithReasoning, textCompletion("NYC is 20°C."));
    const mimo = new MiMo({ ...CONFIG, fetch: fetchMock });

    await mimo.chatWithTools(
      [{ role: "user", content: "Weather?" }],
      tools,
      async () => '{"temp":"20°C"}',
    );

    // Check that reasoning_content was preserved in the messages array
    const calls = (fetchMock as ReturnType<typeof vi.fn>).mock.calls;
    const secondCallBody = JSON.parse(calls[1][1].body as string);
    const messages = secondCallBody.messages as { role: string; reasoning_content?: string }[];
    const assistantMsg = messages.find((m) => m.role === "assistant" && m.reasoning_content);
    expect(assistantMsg?.reasoning_content).toBe("I need to check the weather.");
  });
});
