# Usage & Limits

Check your API key, monitor token usage, and inspect rate limits and model info.

## Check API Key & Usage

```ts
const usage = await mimo.checkUsage();

console.log(usage.ok);    // true = API key is valid
console.log(usage.model); // "mimo-v2.5-pro"
console.log(usage.usage);
// {
//   prompt_tokens: 5,
//   completion_tokens: 1,
//   total_tokens: 6,
//   prompt_tokens_details: { cached_tokens: 0, ... },
//   completion_tokens_details: { reasoning_tokens: 0 }
// }
```

`checkUsage()` sends a minimal prompt ("hi", max 1 token) to the API. Use it to:
- Verify your API key works before running a pipeline
- Estimate per-request token cost
- Check if caching is active (`cached_tokens > 0`)

### Specify a model

```ts
const usage = await mimo.checkUsage("mimo-v2-flash");
```

### Error handling

If the API key is invalid, `checkUsage()` throws an `AuthenticationError`:

```ts
import { AuthenticationError } from "mimo-api";

try {
  await mimo.checkUsage();
} catch (error) {
  if (error instanceof AuthenticationError) {
    console.error("Invalid API key");
  }
}
```

## Rate Limits

```ts
const limits = mimo.limits();

limits.rpm; // 100 — requests per minute
limits.tpm; // 10_000_000 — tokens per minute
```

These are the platform-wide limits. If you hit 429 errors, the SDK retries automatically (see [Error Handling](./errors.md)).

## Model Info

```ts
const limits = mimo.limits();

for (const [id, info] of Object.entries(limits.models)) {
  console.log(`${id}:`);
  console.log(`  Context: ${(info.contextLength / 1000).toLocaleString()}K`);
  console.log(`  Max output: ${(info.maxOutput / 1000).toLocaleString()}K`);
  console.log(`  Category: ${info.category}`);
  console.log(`  Capabilities: ${info.capabilities.join(", ")}`);
}
```

### Output

```
mimo-v2.5-pro:
  Context: 1,000K
  Max output: 131K
  Category: Text Generation — Reasoning
  Capabilities: text, thinking, streaming, function-calling, structured-output, web-search

mimo-v2.5:
  Context: 1,000K
  Max output: 131K
  Category: Multimodal — Full Modal Understanding
  Capabilities: text, image, video, audio, thinking, streaming, function-calling, structured-output, web-search

mimo-v2-flash:
  Context: 256K
  Max output: 65K
  Category: Text Generation — Fast
  Capabilities: text, thinking, streaming, function-calling, structured-output, web-search
```

### Use for model selection

```ts
const limits = mimo.limits();

// Find models that support images
const visionModels = Object.entries(limits.models)
  .filter(([_, info]) => info.capabilities.includes("image"))
  .map(([id]) => id);
// ["mimo-v2.5"]

// Find the cheapest model for a text-only task
const textModels = Object.entries(limits.models)
  .filter(([_, info]) => info.capabilities.includes("text") && !info.capabilities.includes("image"))
  .sort((a, b) => a[1].contextLength - b[1].contextLength);
// mimo-v2-flash first (smallest context = cheapest)
```

## Pricing Reference

Prices per 1M tokens (overseas, as of May 2026):

| Model | Input (cache hit) | Input (cache miss) | Output |
|---|---|---|---|
| `mimo-v2.5-pro` | $0.20 | $1.00 | $3.00 |
| `mimo-v2.5` | $0.08 | $0.40 | $2.00 |
| `mimo-v2-flash` | $0.01 | $0.10 | $0.30 |
| TTS models | Free (limited time) | — | — |

For context >256K, prices double. See [official pricing](https://platform.xiaomimimo.com/docs/en-US/pricing) for current rates.
