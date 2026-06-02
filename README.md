<p align="center">
  <img src="https://raw.githubusercontent.com/tcsenpai/mimoapi/main/.github/logo.png" alt="mimo-api" width="120" />
</p>

<h1 align="center">mimo-api</h1>

<p align="center">
  The <strong>state-of-the-art</strong> TypeScript SDK for the <a href="https://platform.xiaomimimo.com">Xiaomi MiMo</a> Platform API.
</p>

<p align="center">
  Unofficial · open-source · community-built · not affiliated with Xiaomi
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/mimo-api"><img src="https://img.shields.io/npm/v/mimo-api?style=flat-square&color=cb3837&logo=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/mimo-api"><img src="https://img.shields.io/npm/dm/mimo-api?style=flat-square&color=cb3837&logo=npm" alt="npm downloads" /></a>
  <a href="https://bundlephobia.com/package/mimo-api"><img src="https://img.shields.io/bundlephobia/minzip/mimo-api?style=flat-square&color=256029&logo=webpack&logoColor=white" alt="bundle size" /></a>
  <a href="https://github.com/tcsenpai/mimoapi/blob/main/LICENSE"><img src="https://img.shields.io/github/license/tcsenpai/mimoapi?style=flat-square" alt="license" /></a>
  <a href="https://github.com/tcsenpai/mimoapi/actions"><img src="https://img.shields.io/github/actions/workflow/status/tcsenpai/mimoapi/ci.yml?style=flat-square&logo=github" alt="CI" /></a>
  <a href="https://typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5.4+-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://platform.xiaomimimo.com"><img src="https://img.shields.io/badge/MiMo-V2.5-orange?style=flat-square" alt="MiMo V2.5" /></a>
</p>

---

## Features

| Feature | |
|---|---|
| Chat completions (OpenAI-compatible) | ✅ |
| Messages (Anthropic-compatible) | ✅ |
| Streaming with async generators | ✅ |
| Thinking / chain-of-thought | ✅ |
| Function calling / tool use | ✅ |
| Web search | ✅ |
| Image understanding | ✅ |
| Video understanding | ✅ |
| Audio understanding | ✅ |
| Text-to-Speech (TTS) | ✅ |
| Voice cloning | ✅ |
| Voice design | ✅ |
| Structured output (JSON mode) | ✅ |
| Automatic retry with backoff | ✅ |
| Full TypeScript types | ✅ |
| Dual CJS / ESM build | ✅ |

## Supported Models

| Model | Type | Context | Max Output |
|---|---|---|---|
| `mimo-v2.5-pro` | Text (reasoning) | 1M | 128K |
| `mimo-v2.5` | Multimodal (text/image/video/audio) | 1M | 128K |
| `mimo-v2-flash` | Text (fast) | 256K | 64K |
| `mimo-v2.5-tts` | Speech synthesis | 8K | 8K |
| `mimo-v2.5-tts-voiceclone` | Voice cloning | 8K | 8K |
| `mimo-v2.5-tts-voicedesign` | Voice design | 8K | 8K |
| `mimo-v2-tts` | Speech synthesis (legacy) | 8K | 8K |

## Install

```bash
npm install mimo-api
```

```bash
pnpm add mimo-api
```

```bash
yarn add mimo-api
```

```bash
bun add mimo-api
```

## Quick Start

```ts
import { MiMo } from "mimo-api";

const mimo = new MiMo({
  apiKey: process.env.MIMO_API_KEY,
});

// Simple chat
const reply = await mimo.chat("What is the meaning of life?");
console.log(reply);

// Streaming
for await (const token of mimo.chatStream("Tell me a story")) {
  process.stdout.write(token);
}

// Streaming with reasoning
for await (const part of mimo.chatStreamWithReasoning("Solve: 2x + 5 = 15")) {
  if (part.type === "reasoning") console.log(`💭 ${part.text}`);
  else process.stdout.write(part.text);
}
```

## Usage

### OpenAI-Compatible API

```ts
import { MiMo } from "mimo-api";

const mimo = new MiMo({ apiKey: process.env.MIMO_API_KEY });

const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [
    { role: "system", content: "You are a helpful assistant." },
    { role: "user", content: "Explain quantum computing" },
  ],
  thinking: { type: "enabled" },
});

console.log(completion.choices[0].message.content);
console.log(completion.choices[0].message.reasoning_content);
```

### Anthropic-Compatible API

```ts
const message = await mimo.anthropic.create({
  model: "mimo-v2.5-pro",
  max_tokens: 1024,
  system: "You are a helpful assistant.",
  messages: [{ role: "user", content: "Hello!" }],
});

console.log(message.content[0].type === "text" ? message.content[0].text : "");
```

### Function Calling

```ts
const result = await mimo.chatWithTools(
  [{ role: "user", content: "What's the weather in Tokyo?" }],
  [{
    type: "function",
    function: {
      name: "get_weather",
      description: "Get current weather for a city",
      parameters: {
        type: "object",
        properties: { city: { type: "string" } },
        required: ["city"],
      },
    },
  }],
  async (call) => {
    const { city } = JSON.parse(call.function.arguments);
    return JSON.stringify({ city, temperature: "22°C", condition: "Sunny" });
  },
);
```

### Image Understanding

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5",
  messages: [{
    role: "user",
    content: [
      { type: "image_url", image_url: { url: "https://example.com/photo.jpg" } },
      { type: "text", text: "What's in this image?" },
    ],
  }],
});
```

### Video Understanding

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5",
  messages: [{
    role: "user",
    content: [
      {
        type: "video_url",
        video_url: { url: "https://example.com/clip.mp4" },
        fps: 2,
        media_resolution: "default",
      },
      { type: "text", text: "Describe what happens in this video" },
    ],
  }],
});
```

### Audio Understanding

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5",
  messages: [{
    role: "user",
    content: [
      { type: "input_audio", input_audio: { data: "https://example.com/audio.wav" } },
      { type: "text", text: "Transcribe this audio" },
    ],
  }],
});
```

### Text-to-Speech

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-tts",
  messages: [
    { role: "user", content: "Speak in a warm, friendly tone." },
    { role: "assistant", content: "Hello! Welcome to MiMo." },
  ],
  audio: { format: "wav", voice: "Chloe" },
});

const audioData = completion.choices[0].message.audio?.data;
if (audioData) {
  const buffer = Buffer.from(audioData, "base64");
  // Save or play...
}
```

### Voice Design & Cloning

```ts
// Voice design — no audio sample needed
await mimo.openai.create({
  model: "mimo-v2.5-tts-voicedesign",
  messages: [
    { role: "user", content: "A warm, middle-aged female with a gentle British accent." },
    { role: "assistant", content: "Once upon a time..." },
  ],
  audio: { format: "wav", optimize_text_preview: true },
});

// Voice clone — pass a base64 audio sample
await mimo.openai.create({
  model: "mimo-v2.5-tts-voiceclone",
  messages: [
    { role: "user", content: "" },
    { role: "assistant", content: "This is a cloned voice." },
  ],
  audio: { format: "wav", voice: "data:audio/wav;base64,<BASE64>" },
});
```

### Web Search

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "What happened in the news today?" }],
  tools: [{ type: "web_search", web_search: { enabled: true } }],
});

for (const annotation of completion.choices[0].message.annotations ?? []) {
  console.log(`${annotation.title} — ${annotation.url}`);
}
```

### Structured Output

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "List 3 programming languages with their creation years." }],
  response_format: { type: "json_object" },
});

const data = JSON.parse(completion.choices[0].message.content!);
```

## Error Handling

```ts
import { MiMo, RateLimitError, AuthenticationError, ContentFilterError } from "mimo-api";

try {
  await mimo.chat("Hello");
} catch (error) {
  if (error instanceof RateLimitError) {
    console.error(`Rate limited — retry after ${error.retryAfter}s`);
  } else if (error instanceof AuthenticationError) {
    console.error("Invalid API key");
  } else if (error instanceof ContentFilterError) {
    console.error("Content was filtered");
  }
}
```

| Error | Status | |
|---|---|---|
| `BadRequestError` | 400 | Invalid request format or parameters |
| `AuthenticationError` | 401 | Missing or invalid API key |
| `InsufficientBalanceError` | 402 | Account balance depleted |
| `ForbiddenError` | 403 | Region blocked or key restricted |
| `NotFoundError` | 404 | Endpoint or model not found |
| `ContentFilterError` | 421 | Content filtered by safety system |
| `RateLimitError` | 429 | Rate limit or quota exceeded |
| `InternalServerError` | 500 | Server error |
| `ServiceUnavailableError` | 503 | Server overloaded |
| `NetworkError` | 0 | Connection or timeout failure |

## Usage & Limits

```ts
// Check API key validity + token usage from a minimal request
const usage = await mimo.checkUsage();
console.log(usage.ok);                // true = API key works
console.log(usage.model);             // "mimo-v2.5-pro"
console.log(usage.usage.prompt_tokens); // e.g. 5

// Get rate limits and model info
const limits = mimo.limits();
console.log(limits.rpm);               // 100
console.log(limits.tpm);               // 10_000_000
console.log(limits.models["mimo-v2.5"].contextLength); // 1_000_000
console.log(limits.models["mimo-v2.5"].capabilities); // ["text", "image", "video", ...]
```

## Configuration

```ts
const mimo = new MiMo({
  apiKey: "your-api-key",       // or set MIMO_API_KEY env var
  baseURL: "https://api.xiaomimimo.com",  // default
  model: "mimo-v2.5-pro",       // default model
  temperature: 1.0,              // 0–1.5
  topP: 0.95,                    // 0.01–1.0
  maxCompletionTokens: 4096,
  timeout: 300_000,              // 5 minutes
  maxRetries: 3,                 // retry on transient errors
  defaultHeaders: {},            // custom headers
  fetch: customFetch,            // custom fetch impl
});
```

## API Reference

| Method | Returns | |
|---|---|---|
| `mimo.chat(msg, opts?)` | `Promise<string>` | Quick text chat |
| `mimo.chatStream(msg, opts?)` | `AsyncGenerator<string>` | Stream text tokens |
| `mimo.chatStreamWithReasoning(msg, opts?)` | `AsyncGenerator<{type, text}>` | Stream reasoning + content |
| `mimo.chatWithTools(msgs, tools, handler, opts?)` | `Promise<string>` | Auto tool-calling loop |
| `mimo.checkUsage(model?)` | `Promise<UsageInfo>` | API key check + token usage |
| `mimo.limits()` | `LimitsInfo` | Rate limits + model info |
| `mimo.openai.create(req)` | `Promise<ChatCompletion>` | OpenAI-compatible |
| `mimo.openai.createStream(req)` | `AsyncIterable<ChatCompletionChunk>` | OpenAI streaming |
| `mimo.openai.createStreamAndCollect(req)` | `Promise<ChatCompletion>` | Stream + collect |
| `mimo.anthropic.create(req)` | `Promise<Anthropic.Message>` | Anthropic-compatible |
| `mimo.anthropic.createStream(req)` | `AsyncIterable<Anthropic.StreamEvent>` | Anthropic streaming |
| `mimo.anthropic.createStreamAndCollect(req)` | `Promise<Anthropic.Message>` | Stream + collect |

Full API docs: [`docs/`](./docs/)

## Requirements

- Node.js ≥ 18.0.0
- TypeScript ≥ 5.0 (for type imports)

## License

MIT — community project, not affiliated with Xiaomi.
