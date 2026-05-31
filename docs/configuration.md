# Configuration

All configuration is passed to the `MiMo` constructor.

## Constructor Options

```ts
import { MiMo } from "mimo-api";

const mimo = new MiMo({
  apiKey: "your-api-key",
  baseURL: "https://api.xiaomimimo.com",
  model: "mimo-v2.5-pro",
  temperature: 1.0,
  topP: 0.95,
  maxCompletionTokens: 4096,
  timeout: 300_000,
  maxRetries: 3,
  defaultHeaders: {},
  fetch: globalThis.fetch,
});
```

### Full Reference

| Option | Type | Default | Description |
|---|---|---|---|
| `apiKey` | `string` | `MIMO_API_KEY` env var | API key for authentication |
| `baseURL` | `string` | `https://api.xiaomimimo.com` | API base URL |
| `model` | `string` | `"mimo-v2.5-pro"` | Default model for all requests |
| `temperature` | `number` | model default | Default sampling temperature (0–1.5) |
| `topP` | `number` | `0.95` | Default nucleus sampling threshold |
| `maxCompletionTokens` | `number` | model default | Default max completion tokens |
| `timeout` | `number` | `300_000` (5 min) | Request timeout in milliseconds |
| `maxRetries` | `number` | `3` | Retries on transient errors (429/500/503/network) |
| `defaultHeaders` | `Record<string, string>` | `{}` | Custom headers on every request |
| `fetch` | `typeof fetch` | `globalThis.fetch` | Custom fetch implementation |

## Environment Variables

| Variable | Description |
|---|---|
| `MIMO_API_KEY` | API key (used when `apiKey` is not passed) |

## Per-Request Overrides

Every option (except `apiKey`, `baseURL`, `timeout`, `maxRetries`, `defaultHeaders`, `fetch`) can be overridden per request:

```ts
// Override model for this call only
await mimo.chat("Hello", { model: "mimo-v2-flash" });

// Override via OpenAI-compatible API
await mimo.openai.create({
  model: "mimo-v2-flash",
  temperature: 0.3,
  messages: [...],
});
```

## Custom Fetch

Pass a custom fetch for proxies, logging, or testing:

```ts
import { MiMo } from "mimo-api";

const mimo = new MiMo({
  fetch: async (url, init) => {
    console.log(`→ ${init?.method} ${url}`);
    const response = await globalThis.fetch(url, init);
    console.log(`← ${response.status}`);
    return response;
  },
});
```

## Proxy

Route through a proxy by overriding `baseURL`:

```ts
const mimo = new MiMo({
  baseURL: "https://your-proxy.example.com/v1",
  apiKey: "your-key",
});
```

## Multiple Instances

Create separate instances for different use cases:

```ts
const fastMimo = new MiMo({ model: "mimo-v2-flash", apiKey: "..." });
const proMimo = new MiMo({ model: "mimo-v2.5-pro", apiKey: "..." });
```

## Token Plan vs Pay-as-You-Go

MiMo offers two billing models:

| | Pay-as-you-go | Token Plan |
|---|---|---|
| Auth | Standard API key | Dedicated base URL + key |
| Pricing | Per-token | Prepaid credits |
| Base URL | `https://api.xiaomimimo.com` | Token Plan-specific URL |

If using the Token Plan, set `baseURL` to the Token Plan endpoint provided in your console.

## Rate Limits

All models share the same limits:

| | Limit |
|---|---|
| RPM (requests per minute) | 100 |
| TPM (tokens per minute) | 10M |

If you hit 429 errors, the SDK retries automatically. For sustained high throughput, consider:
- Caching responses
- Batching requests
- Using `mimo-v2-flash` for non-critical tasks
- Upgrading your plan
