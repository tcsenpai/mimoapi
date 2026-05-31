# OpenAI-Compatible API

The OpenAI-compatible endpoint is at `POST /v1/chat/completions`. This is the most full-featured interface — supports everything MiMo offers.

## Non-Streaming

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [
    { role: "system", content: "You are a helpful assistant." },
    { role: "user", content: "Explain quantum computing in one paragraph." },
  ],
  temperature: 1.0,
  top_p: 0.95,
  max_completion_tokens: 2048,
});
```

### Response

```ts
const choice = completion.choices[0];

choice.message.content;             // string | null — the reply
choice.message.reasoning_content;   // string | null — thinking trace (if thinking enabled)
choice.message.tool_calls;          // ToolCall[] | null — tool calls (if any)
choice.message.annotations;         // WebSearchAnnotation[] | null — URLs from web search
choice.message.audio;               // AudioResponse | null — audio data (TTS)
choice.finish_reason;               // "stop" | "length" | "tool_calls" | "content_filter" | ...
completion.usage;                   // { prompt_tokens, completion_tokens, total_tokens, ... }
```

## Streaming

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

### Stream + Collect

If you want streaming behavior but also need the final assembled object:

```ts
const result = await mimo.openai.createStreamAndCollect({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "Hi" }],
});

// result is a full ChatCompletion with .choices[0].message.content
// result.chunks contains all raw SSE chunks
```

## Thinking / Reasoning

Enable chain-of-thought reasoning:

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "What is 27 × 483?" }],
  thinking: { type: "enabled" },
});

const msg = completion.choices[0].message;
console.log("Thinking:", msg.reasoning_content);
console.log("Answer:", msg.content);
```

**Notes:**
- `mimo-v2.5-pro` and `mimo-v2.5` have thinking **enabled** by default
- `mimo-v2-flash` has thinking **disabled** by default
- In thinking mode, temperature is forced to `1.0` on pro/2.5 models
- In multi-turn tool calls, you **must** pass `reasoning_content` back in subsequent requests

## Structured Output

### JSON Mode

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "List 3 languages with creation years" }],
  response_format: { type: "json_object" },
});

const data = JSON.parse(completion.choices[0].message.content!);
```

### JSON Schema

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "List languages" }],
  response_format: {
    type: "json_schema",
    json_schema: {
      name: "languages",
      schema: {
        type: "object",
        properties: {
          languages: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                year: { type: "integer" },
              },
            },
          },
        },
      },
    },
  },
});
```

## Request Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `model` | `string` | `"mimo-v2.5-pro"` | Model ID |
| `messages` | `Message[]` | **required** | Conversation messages |
| `temperature` | `number` | `1.0` | Sampling temperature (0–1.5) |
| `top_p` | `number` | `0.95` | Nucleus sampling (0.01–1.0) |
| `max_completion_tokens` | `number` | model default | Max tokens to generate |
| `stop` | `string \| string[]` | `null` | Stop sequences (max 4) |
| `frequency_penalty` | `number` | `0` | Frequency penalty (−2 to 2) |
| `presence_penalty` | `number` | `0` | Presence penalty (−2 to 2) |
| `stream` | `boolean` | `false` | Enable streaming (use `createStream` instead) |
| `response_format` | `ResponseFormat` | — | Structured output format |
| `tools` | `(Tool \| WebSearchTool)[]` | — | Available tools |
| `tool_choice` | `string` | `"auto"` | Tool selection mode |
| `audio` | `AudioConfig` | — | TTS configuration |
| `thinking` | `ThinkingConfig` | — | Thinking mode |
| `user` | `string` | — | End-user identifier |

## Message Types

```ts
// Developer instruction (highest priority)
{ role: "developer", content: "Always respond in JSON." }

// System prompt
{ role: "system", content: "You are a pirate." }

// User message (text)
{ role: "user", content: "Hello!" }

// User message (multimodal — see multimodal.md)
{ role: "user", content: [
  { type: "image_url", image_url: { url: "..." } },
  { type: "text", text: "What's this?" },
]}

// Assistant message (for multi-turn)
{ role: "assistant", content: "Hi there!" }

// Assistant with tool calls (pass back from previous turn)
{ role: "assistant", content: null, tool_calls: [...] }

// Tool result (pass back after executing a tool call)
{ role: "tool", tool_call_id: "call_123", content: '{"temp":"22°C"}' }
```
