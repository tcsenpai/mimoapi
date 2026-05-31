# Anthropic-Compatible API

The Anthropic-compatible endpoint is at `POST /anthropic/v1/messages`. Follows the Anthropic Messages API spec.

## Non-Streaming

```ts
const message = await mimo.anthropic.create({
  model: "mimo-v2.5-pro",
  max_tokens: 1024,
  system: "You are a helpful assistant.",
  messages: [{ role: "user", content: "Hello!" }],
});

console.log(message.content[0].type === "text" ? message.content[0].text : "");
```

### Response

```ts
message.id;           // "msg_..."
message.type;         // "message"
message.role;         // "assistant"
message.model;        // "mimo-v2.5-pro"
message.stop_reason;  // "end_turn" | "max_tokens" | "tool_use" | "content_filter"
message.content;      // ContentBlock[]
message.usage;        // { input_tokens, output_tokens }
```

### Content Blocks

The response `content` array contains typed blocks:

```ts
// Text
{ type: "text", text: "Hello!" }

// Thinking (when thinking is enabled)
{ type: "thinking", thinking: "Let me reason about this..." }

// Tool use
{ type: "tool_use", id: "tu_1", name: "get_weather", input: { city: "Tokyo" } }
```

## Streaming

```ts
const stream = await mimo.anthropic.createStream({
  model: "mimo-v2.5-pro",
  max_tokens: 1024,
  messages: [{ role: "user", content: "Tell me a joke" }],
});

for await (const event of stream) {
  switch (event.type) {
    case "content_block_delta":
      if (event.delta.type === "text_delta") process.stdout.write(event.delta.text);
      if (event.delta.type === "thinking_delta") process.stdout.write(`💭${event.delta.thinking}`);
      break;
    case "message_stop":
      console.log("\n--- Done ---");
      break;
  }
}
```

### Stream + Collect

```ts
const result = await mimo.anthropic.createStreamAndCollect({
  model: "mimo-v2.5-pro",
  max_tokens: 1024,
  messages: [{ role: "user", content: "Hi" }],
});

// result is a full Anthropic.Message with assembled content blocks
// result.events contains all raw SSE events
```

## Thinking

```ts
const message = await mimo.anthropic.create({
  model: "mimo-v2.5-pro",
  max_tokens: 4096,
  thinking: { type: "enabled" },
  messages: [{ role: "user", content: "What's 27 × 483?" }],
});

for (const block of message.content) {
  if (block.type === "thinking") console.log("💭", block.thinking);
  if (block.type === "text") console.log("Answer:", block.text);
}
```

## Tool Use

```ts
const message = await mimo.anthropic.create({
  model: "mimo-v2.5-pro",
  max_tokens: 1024,
  messages: [{ role: "user", content: "Weather in Tokyo?" }],
  tools: [{
    name: "get_weather",
    description: "Get weather for a city",
    input_schema: {
      type: "object",
      properties: { city: { type: "string" } },
      required: ["city"],
    },
  }],
});

if (message.stop_reason === "tool_use") {
  const toolBlock = message.content.find(b => b.type === "tool_use");
  if (toolBlock?.type === "tool_use") {
    console.log(`Call: ${toolBlock.name}(${JSON.stringify(toolBlock.input)})`);
  }
}
```

## Request Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `model` | `string` | `"mimo-v2.5-pro"` | Model ID |
| `messages` | `MessageParam[]` | **required** | Input messages |
| `max_tokens` | `number` | `4096` | Max tokens to generate |
| `system` | `string \| ContentBlock[]` | — | System prompt |
| `temperature` | `number` | model default | Sampling temperature (0–1.5) |
| `top_p` | `number` | `0.95` | Nucleus sampling |
| `stop_sequences` | `string[]` | `null` | Custom stop sequences |
| `stream` | `boolean` | `false` | Enable streaming |
| `thinking` | `ThinkingConfig` | — | Thinking mode |
| `tools` | `Tool[]` | — | Tool definitions |
| `tool_choice` | `ToolChoice` | — | Tool selection |

## Differences from OpenAI API

| | OpenAI | Anthropic |
|---|---|---|
| System prompt | `{ role: "system", content: "..." }` in messages | `system` field at top level |
| Thinking field | `reasoning_content` | `{ type: "thinking" }` content block |
| Tool calls | `tool_calls` on message | `{ type: "tool_use" }` content block |
| Tool results | `{ role: "tool", tool_call_id, content }` | `{ type: "tool_result", tool_use_id, content }` |
