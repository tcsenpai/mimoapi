# Streaming

All API endpoints support Server-Sent Events (SSE) streaming. mimo-api exposes streams as async iterables — just `for await`.

## OpenAI Streaming

### Basic

```ts
const stream = await mimo.openai.createStream({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "Tell me a story" }],
});

for await (const chunk of stream) {
  const delta = chunk.choices[0]?.delta;
  if (delta?.content) process.stdout.write(delta.content);
}
```

### With Reasoning

```ts
const stream = await mimo.openai.createStream({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "Solve 27 × 483" }],
  thinking: { type: "enabled" },
});

for await (const chunk of stream) {
  const delta = chunk.choices[0]?.delta;
  if (delta?.reasoning_content) process.stdout.write(`💭${delta.reasoning_content}`);
  if (delta?.content) process.stdout.write(delta.content);
}
```

### Convenience Methods

```ts
// Stream text tokens
for await (const token of mimo.chatStream("Hello")) { ... }

// Stream reasoning + content as typed objects
for await (const part of mimo.chatStreamWithReasoning("Solve this")) {
  if (part.type === "reasoning") { ... }
  else { ... }
}
```

### Stream + Collect

```ts
const result = await mimo.openai.createStreamAndCollect({ messages });
// result.choices[0].message.content — full text
// result.choices[0].message.reasoning_content — full reasoning
// result.choices[0].message.tool_calls — assembled tool calls
// result.chunks — raw SSE chunks
```

## Anthropic Streaming

### Basic

```ts
const stream = await mimo.anthropic.createStream({
  model: "mimo-v2.5-pro",
  max_tokens: 1024,
  messages: [{ role: "user", content: "Hello" }],
});

for await (const event of stream) {
  switch (event.type) {
    case "message_start":
      console.log(`Started: ${event.message.id}`);
      break;
    case "content_block_delta":
      if (event.delta.type === "text_delta") process.stdout.write(event.delta.text);
      if (event.delta.type === "thinking_delta") process.stdout.write(`💭${event.delta.thinking}`);
      break;
    case "content_block_stop":
      break;
    case "message_delta":
      if (event.delta.stop_reason) console.log(`\nReason: ${event.delta.stop_reason}`);
      break;
    case "message_stop":
      break;
  }
}
```

### Stream + Collect

```ts
const result = await mimo.anthropic.createStreamAndCollect({ max_tokens: 1024, messages });
// result.content — assembled ContentBlock[]
// result.events — raw SSE events
```

## TTS Streaming

```ts
const stream = await mimo.openai.createStream({
  model: "mimo-v2.5-tts",
  messages: [
    { role: "user", content: "Speak cheerfully." },
    { role: "assistant", content: "Hello!" },
  ],
  audio: { format: "pcm16", voice: "Chloe" },
});

const chunks: Buffer[] = [];
for await (const chunk of stream) {
  const audioData = chunk.choices[0]?.delta?.audio?.data;
  if (audioData) chunks.push(Buffer.from(audioData, "base64"));
}
// Buffer.concat(chunks) → 24kHz PCM16LE mono
```

## Event Types (Anthropic)

| Event | Description |
|---|---|
| `message_start` | Stream started, includes message metadata |
| `content_block_start` | New content block (text, thinking, tool_use) |
| `content_block_delta` | Incremental content (`text_delta`, `thinking_delta`, `input_json_delta`) |
| `content_block_stop` | Content block finished |
| `message_delta` | Message-level updates (stop_reason, usage) |
| `message_stop` | Stream complete |

## Backpressure

The SSE parser reads from the `ReadableStream` using its built-in backpressure mechanism. If your processing is slow, the stream will automatically pause reading until you're ready for more data.

## Error Handling

Stream errors are thrown as exceptions. Wrap in try/catch:

```ts
try {
  for await (const chunk of stream) { ... }
} catch (error) {
  if (error instanceof RateLimitError) {
    console.error("Rate limited");
  }
}
```

If the stream is interrupted mid-way, the `ReadableStream` reader is released in a `finally` block to prevent resource leaks.
