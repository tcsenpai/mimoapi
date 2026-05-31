import { describe, it, expect, vi } from "vitest";
import { MiMoChatCompletions } from "../src/openai.js";
import type { ChatCompletion, ChatCompletionRequest } from "../src/types.js";

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

function mockFetchCapture(): { fetch: typeof globalThis.fetch; getBody: () => ChatCompletionRequest } {
  let captured: ChatCompletionRequest;
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    captured = JSON.parse(init!.body as string);
    return new Response(
      JSON.stringify({
        id: "test",
        object: "chat.completion",
        created: 0,
        model: "mimo-v2.5",
        choices: [{ index: 0, message: { role: "assistant", content: "OK", tool_calls: null }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 },
      } satisfies ChatCompletion),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof globalThis.fetch;

  return { fetch, getBody: () => captured! };
}

const CONFIG = { apiKey: "test-key", maxRetries: 0 };

// ──────────────────────────────────────────────────────────────────────────────
// Image Understanding
// ──────────────────────────────────────────────────────────────────────────────

describe("Image understanding", () => {
  it("sends image_url with public URL", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: { url: "https://example.com/cat.jpg" },
            },
            { type: "text", text: "What's in this image?" },
          ],
        },
      ],
    });

    const body = getBody();
    expect(body.messages[0].role).toBe("user");
    const content = body.messages[0].content;
    expect(Array.isArray(content)).toBe(true);
    if (Array.isArray(content)) {
      expect(content).toHaveLength(2);
      expect(content[0]).toEqual({
        type: "image_url",
        image_url: { url: "https://example.com/cat.jpg" },
      });
      expect(content[1]).toEqual({ type: "text", text: "What's in this image?" });
    }
  });

  it("sends image_url with detail level", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: {
                url: "https://example.com/chart.png",
                detail: "high",
              },
            },
            { type: "text", text: "Read the chart" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect(content[0]).toEqual({
        type: "image_url",
        image_url: { url: "https://example.com/chart.png", detail: "high" },
      });
    }
  });

  it("sends image_url with base64 data URI", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const dataUri = `data:image/png;base64,${base64}`;

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: dataUri } },
            { type: "text", text: "Describe this tiny image" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect((content[0] as { image_url: { url: string } }).image_url.url).toMatch(/^data:image\/png;base64,/);
    }
  });

  it("sends multiple images in one message", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: "https://example.com/img1.jpg" } },
            { type: "image_url", image_url: { url: "https://example.com/img2.jpg" } },
            { type: "text", text: "Compare these two images" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect(content).toHaveLength(3);
      expect(content[0]).toHaveProperty("type", "image_url");
      expect(content[1]).toHaveProperty("type", "image_url");
      expect(content[2]).toHaveProperty("type", "text");
    }
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Video Understanding
// ──────────────────────────────────────────────────────────────────────────────

describe("Video understanding", () => {
  it("sends video_url with public URL", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "video_url",
              video_url: { url: "https://example.com/clip.mp4" },
            },
            { type: "text", text: "Describe what happens in this video" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    expect(Array.isArray(content)).toBe(true);
    if (Array.isArray(content)) {
      expect(content[0]).toEqual({
        type: "video_url",
        video_url: { url: "https://example.com/clip.mp4" },
      });
    }
  });

  it("sends video_url with fps and media_resolution", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "video_url",
              video_url: { url: "https://example.com/long-video.mp4" },
              fps: 2,
              media_resolution: "default",
            },
            { type: "text", text: "Summarize this video" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect(content[0]).toEqual({
        type: "video_url",
        video_url: { url: "https://example.com/long-video.mp4" },
        fps: 2,
        media_resolution: "default",
      });
    }
  });

  it("sends video with base64 data URI", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    const dataUri = "data:video/mp4;base64,AAAAIGZ0eXBpc29t";

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            { type: "video_url", video_url: { url: dataUri } },
            { type: "text", text: "What's in this video?" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect((content[0] as { video_url: { url: string } }).video_url.url).toMatch(/^data:video\/mp4;base64,/);
    }
  });

  it("sends video with low media_resolution", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "video_url",
              video_url: { url: "https://example.com/clip.mp4" },
              fps: 1,
              media_resolution: "low",
            },
            { type: "text", text: "Quick summary" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect((content[0] as { media_resolution?: string }).media_resolution).toBe("low");
    }
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Audio Understanding
// ──────────────────────────────────────────────────────────────────────────────

describe("Audio understanding", () => {
  it("sends input_audio with URL", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "input_audio",
              input_audio: {
                data: "https://example.com/audio.wav",
                format: "wav",
              },
            },
            { type: "text", text: "Transcribe this audio" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    expect(Array.isArray(content)).toBe(true);
    if (Array.isArray(content)) {
      expect(content[0]).toEqual({
        type: "input_audio",
        input_audio: { data: "https://example.com/audio.wav", format: "wav" },
      });
    }
  });

  it("sends input_audio with base64 data", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    const base64Audio = "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "input_audio",
              input_audio: {
                data: base64Audio,
                format: "wav",
              },
            },
            { type: "text", text: "What's in this audio?" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect((content[0] as { input_audio: { data: string } }).input_audio.data).toBe(base64Audio);
    }
  });

  it("sends input_audio with mp3 format", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "input_audio",
              input_audio: {
                data: "https://example.com/podcast.mp3",
                format: "mp3",
              },
            },
            { type: "text", text: "Summarize this podcast" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect((content[0] as { input_audio: { format?: string } }).input_audio.format).toBe("mp3");
    }
  });

  it("sends input_audio without format (optional)", async () => {
    const { fetch, getBody } = mockFetchCapture();
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch });

    await chat.create({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "input_audio",
              input_audio: { data: "https://example.com/audio.wav" },
            },
            { type: "text", text: "Describe" },
          ],
        },
      ],
    });

    const body = getBody();
    const content = body.messages[0].content;
    if (Array.isArray(content)) {
      expect((content[0] as { input_audio: { format?: string } }).input_audio.format).toBeUndefined();
    }
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// TTS (Text-to-Speech) Output
// ──────────────────────────────────────────────────────────────────────────────

describe("TTS (audio output)", () => {
  function ttsCompletion(audioData: string, finalTextPreview?: string) {
    return new Response(
      JSON.stringify({
        id: "tts-1",
        object: "chat.completion",
        created: 0,
        model: "mimo-v2.5-tts",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: null,
              audio: {
                id: "audio-1",
                data: audioData,
                expires_at: null,
                transcript: null,
              },
              ...(finalTextPreview ? { final_text_preview: finalTextPreview } : {}),
            },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }

  it("sends TTS request with built-in voice", async () => {
    let capturedBody: Record<string, unknown> = {};
    const base64Audio = "UklGRiQAAABXQVZFZm10IBAAAAA=";
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return ttsCompletion(base64Audio);
    }) as unknown as typeof globalThis.fetch;

    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    const result = await chat.create({
      model: "mimo-v2.5-tts",
      messages: [
        { role: "user", content: "Speak in a cheerful tone." },
        { role: "assistant", content: "Hello! Welcome to MiMo!" },
      ],
      audio: { format: "wav", voice: "Chloe" },
    });

    // Check request body
    expect(capturedBody.audio).toEqual({ format: "wav", voice: "Chloe" });
    expect(capturedBody.model).toBe("mimo-v2.5-tts");

    // Check response
    expect(result.choices[0].message.audio).toBeDefined();
    expect(result.choices[0].message.audio!.data).toBe(base64Audio);
    expect(result.choices[0].message.audio!.id).toBe("audio-1");
  });

  it("sends TTS request with all built-in voices", async () => {
    const voices = ["mimo_default", "冰糖", "茉莉", "苏打", "白桦", "Mia", "Chloe", "Milo", "Dean"];

    for (const voice of voices) {
      let capturedBody: Record<string, unknown> = {};
      const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        capturedBody = JSON.parse(init!.body as string);
        return ttsCompletion("base64data");
      }) as unknown as typeof globalThis.fetch;

      const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });
      await chat.create({
        model: "mimo-v2.5-tts",
        messages: [
          { role: "user", content: "Test" },
          { role: "assistant", content: "Test content" },
        ],
        audio: { format: "wav", voice },
      });

      expect(capturedBody.audio).toEqual({ format: "wav", voice });
    }
  });

  it("sends voice design request with optimize_text_preview", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return ttsCompletion("audio-data", "Optimized broadcast text");
    }) as unknown as typeof globalThis.fetch;

    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    const result = await chat.create({
      model: "mimo-v2.5-tts-voicedesign",
      messages: [
        { role: "user", content: "A warm, middle-aged female narrator with a gentle British accent." },
        { role: "assistant", content: "Once upon a time..." },
      ],
      audio: { format: "wav", optimize_text_preview: true },
    });

    expect(capturedBody.audio).toEqual({ format: "wav", optimize_text_preview: true });
    expect(result.choices[0].message.final_text_preview).toBe("Optimized broadcast text");
  });

  it("sends voice design request without assistant message (optimize_text_preview=true)", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return ttsCompletion("audio-data", "Auto-generated text");
    }) as unknown as typeof globalThis.fetch;

    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    await chat.create({
      model: "mimo-v2.5-tts-voicedesign",
      messages: [
        { role: "user", content: "A young male tone." },
      ],
      audio: { format: "wav", optimize_text_preview: true },
    });

    // Should only have user message, no assistant
    expect(capturedBody.messages).toHaveLength(1);
    expect((capturedBody.messages as { role: string }[])[0].role).toBe("user");
  });

  it("sends voice clone request with base64 audio sample", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return ttsCompletion("cloned-audio-data");
    }) as unknown as typeof globalThis.fetch;

    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });
    const sampleBase64 = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAA=";

    await chat.create({
      model: "mimo-v2.5-tts-voiceclone",
      messages: [
        { role: "user", content: "" },
        { role: "assistant", content: "This is a voice clone test." },
      ],
      audio: { format: "wav", voice: sampleBase64 },
    });

    expect(capturedBody.audio).toEqual({ format: "wav", voice: sampleBase64 });
    expect(capturedBody.model).toBe("mimo-v2.5-tts-voiceclone");
  });

  it("sends TTS with pcm16 format for streaming", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return ttsCompletion("pcm-data");
    }) as unknown as typeof globalThis.fetch;

    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    await chat.create({
      model: "mimo-v2.5-tts",
      messages: [
        { role: "user", content: "Test" },
        { role: "assistant", content: "Hello" },
      ],
      audio: { format: "pcm16", voice: "mimo_default" },
    });

    expect(capturedBody.audio).toEqual({ format: "pcm16", voice: "mimo_default" });
  });

  it("sends TTS with mp3 format", async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return ttsCompletion("mp3-data");
    }) as unknown as typeof globalThis.fetch;

    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    await chat.create({
      model: "mimo-v2.5-tts",
      messages: [
        { role: "user", content: "Test" },
        { role: "assistant", content: "Hello" },
      ],
      audio: { format: "mp3", voice: "Mia" },
    });

    expect(capturedBody.audio).toEqual({ format: "mp3", voice: "Mia" });
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Multimodal + Streaming
// ──────────────────────────────────────────────────────────────────────────────

describe("Multimodal streaming", () => {
  it("streams audio chunks from TTS", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      {
        id: "tts-s1", object: "chat.completion.chunk" as const, created: 1000, model: "mimo-v2.5-tts",
        choices: [{ index: 0, delta: { role: "assistant" as const }, finish_reason: null }],
        usage: null,
      },
      {
        id: "tts-s1", object: "chat.completion.chunk" as const, created: 1000, model: "mimo-v2.5-tts",
        choices: [{ index: 0, delta: { audio: { id: "a1", data: "chunk1base64", expires_at: null, transcript: null } }, finish_reason: null }],
        usage: null,
      },
      {
        id: "tts-s1", object: "chat.completion.chunk" as const, created: 1000, model: "mimo-v2.5-tts",
        choices: [{ index: 0, delta: { audio: { id: "a1", data: "chunk2base64", expires_at: null, transcript: null } }, finish_reason: "stop" }],
        usage: null,
      },
    ];

    const parts = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
    const bytes = encoder.encode(parts);

    const stream = new ReadableStream({
      start(controller) { controller.enqueue(bytes); controller.close(); },
    });

    const response = new Response(stream, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });

    const fetchMock = vi.fn(async () => response) as unknown as typeof globalThis.fetch;
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    const s = await chat.createStream({
      model: "mimo-v2.5-tts",
      messages: [
        { role: "user", content: "Speak cheerfully." },
        { role: "assistant", content: "Hello!" },
      ],
      audio: { format: "pcm16", voice: "Chloe" },
    });

    const received = [];
    for await (const chunk of s) received.push(chunk);

    expect(received).toHaveLength(3);
    // First chunk has role
    expect(received[0].choices[0].delta.role).toBe("assistant");
    // Second and third have audio data
    expect(received[1].choices[0].delta.audio?.data).toBe("chunk1base64");
    expect(received[2].choices[0].delta.audio?.data).toBe("chunk2base64");
  });

  it("streams image understanding response with reasoning", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      {
        id: "img-s1", object: "chat.completion.chunk" as const, created: 1000, model: "mimo-v2.5",
        choices: [{ index: 0, delta: { role: "assistant" as const, reasoning_content: "Looking at the image..." }, finish_reason: null }],
        usage: null,
      },
      {
        id: "img-s1", object: "chat.completion.chunk" as const, created: 1000, model: "mimo-v2.5",
        choices: [{ index: 0, delta: { content: "I see a forest scene." }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1024, completion_tokens: 50, total_tokens: 1074 },
      },
    ];

    const parts = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
    const bytes = encoder.encode(parts);

    const stream = new ReadableStream({
      start(controller) { controller.enqueue(bytes); controller.close(); },
    });

    const response = new Response(stream, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });

    const fetchMock = vi.fn(async () => response) as unknown as typeof globalThis.fetch;
    const chat = new MiMoChatCompletions({ ...CONFIG, fetch: fetchMock });

    const result = await chat.createStreamAndCollect({
      model: "mimo-v2.5",
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: "https://example.com/forest.png" } },
            { type: "text", text: "Describe this image" },
          ],
        },
      ],
    });

    expect(result.choices[0].message.reasoning_content).toBe("Looking at the image...");
    expect(result.choices[0].message.content).toBe("I see a forest scene.");
  });
});
