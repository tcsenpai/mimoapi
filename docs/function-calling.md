# Function Calling

MiMo supports function calling (tool use) on all text models except TTS variants. You define tools, the model calls them, you execute and return results.

## Define Tools

```ts
const tools = [
  {
    type: "function" as const,
    function: {
      name: "get_weather",
      description: "Get current weather for a city",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string", description: "City name" },
          unit: { type: "string", enum: ["celsius", "fahrenheit"], default: "celsius" },
        },
        required: ["city"],
      },
    },
  },
];
```

## Automatic Tool Loop

The simplest approach — `chatWithTools` handles the entire loop:

```ts
const result = await mimo.chatWithTools(
  [{ role: "user", content: "What's the weather in Tokyo?" }],
  tools,
  async (call) => {
    if (call.function.name === "get_weather") {
      const { city } = JSON.parse(call.function.arguments);
      // Call your real API here
      return JSON.stringify({ city, temp: "22°C", condition: "Sunny" });
    }
    throw new Error(`Unknown tool: ${call.function.name}`);
  },
  { maxIterations: 10 }, // optional
);

console.log(result); // Final text answer incorporating tool results
```

### How the Loop Works

1. You send messages + tool definitions
2. Model decides whether to call a tool or answer directly
3. If tool call → your handler executes → result sent back → go to step 2
4. If text answer → loop ends → returns the text

### Error Handling in Tools

If your handler throws, the error message is sent back to the model:

```ts
async (call) => {
  try {
    return await callExternalAPI(call.function.arguments);
  } catch (error) {
    throw new Error(`API timeout: ${error.message}`);
    // Model sees: "Error: API timeout: ..." and can retry or apologize
  }
}
```

### Preserving Reasoning

When thinking mode is enabled, the tool loop automatically preserves `reasoning_content` in subsequent requests. This is required by the MiMo API for multi-turn tool calls.

## Manual Tool Loop

For full control, use the OpenAI API directly:

```ts
import { MiMo, type Message } from "mimo-api";

const mimo = new MiMo({ apiKey: process.env.MIMO_API_KEY });
const messages: Message[] = [{ role: "user", content: "Weather in Tokyo?" }];

while (true) {
  const completion = await mimo.openai.create({
    model: "mimo-v2.5-pro",
    messages,
    tools,
  });

  const msg = completion.choices[0].message;

  // Add assistant message (with tool_calls if any)
  messages.push(msg);

  if (msg.tool_calls) {
    for (const toolCall of msg.tool_calls) {
      const result = await executeTool(toolCall);
      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: result,
      });
    }
  } else {
    // Final text answer
    console.log(msg.content);
    break;
  }
}
```

## Web Search

MiMo has a built-in web search tool:

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-pro",
  messages: [{ role: "user", content: "What happened in the news today?" }],
  tools: [{ type: "web_search", web_search: { enabled: true } }],
});

const msg = completion.choices[0].message;
console.log(msg.content);

// Access source URLs
for (const annotation of msg.annotations ?? []) {
  console.log(`${annotation.title} — ${annotation.url}`);
  console.log(`  Source: ${annotation.site_name}`);
  console.log(`  Summary: ${annotation.summary}`);
}
```

### Web Search Usage

Track web search API usage:

```ts
completion.usage?.web_search_usage?.tool_usage; // number of API calls
completion.usage?.web_search_usage?.page_usage; // number of pages returned
```

## Parallel Tool Calls

The model may call multiple tools in parallel. When using `chatWithTools`, each tool call is executed sequentially and results are returned in order. For parallel execution, use the manual loop and `Promise.all`:

```ts
if (msg.tool_calls) {
  const results = await Promise.all(
    msg.tool_calls.map(async (tc) => ({
      tool_call_id: tc.id,
      content: await executeTool(tc),
    })),
  );
  for (const result of results) {
    messages.push({ role: "tool", ...result });
  }
}
```

## Strict Mode

Enable strict JSON schema adherence:

```ts
{
  type: "function",
  function: {
    name: "get_weather",
    parameters: { /* JSON Schema */ },
    strict: true,  // model follows schema exactly
  },
}
```

## Tool Choice

Control how the model selects tools:

```ts
await mimo.openai.create({
  // ...
  tool_choice: "auto",  // model decides (default)
});
```

**Note:** The MiMo API currently only supports `auto` mode. Other values are accepted but ignored.
