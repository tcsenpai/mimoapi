# Error Handling

mimo-api throws typed errors for every MiMo API error code. All errors extend `MiMoError`.

## Error Classes

| Class | Status | Cause | Retryable? |
|---|---|---|---|
| `BadRequestError` | 400 | Invalid request format, missing params | No |
| `AuthenticationError` | 401 | Invalid or missing API key | No |
| `InsufficientBalanceError` | 402 | Account balance depleted | No |
| `ForbiddenError` | 403 | Region blocked or key restricted | No |
| `NotFoundError` | 404 | Model or endpoint not found | No |
| `ContentFilterError` | 421 | Content filtered by safety system | No |
| `RateLimitError` | 429 | Rate limit or quota exceeded | **Yes** |
| `InternalServerError` | 500 | Server error | **Yes** |
| `ServiceUnavailableError` | 503 | Server overloaded | **Yes** |
| `NetworkError` | 0 | Connection timeout or DNS failure | **Yes** |

## Catching Errors

```ts
import {
  MiMo,
  MiMoError,
  RateLimitError,
  AuthenticationError,
  ContentFilterError,
  isRetryable,
} from "mimo-api";

const mimo = new MiMo({ apiKey: process.env.MIMO_API_KEY });

try {
  await mimo.chat("Hello");
} catch (error) {
  if (error instanceof RateLimitError) {
    console.error(`Rate limited — retry after ${error.retryAfter}s`);
  } else if (error instanceof AuthenticationError) {
    console.error("Invalid API key — check MIMO_API_KEY");
  } else if (error instanceof ContentFilterError) {
    console.error("Content was filtered — adjust your prompt");
  } else if (error instanceof MiMoError) {
    console.error(`API error ${error.status}: ${error.message}`);
    console.error(`Request ID: ${error.requestId}`);
  }
}
```

## Auto-Retry

The client automatically retries on transient errors (429, 500, 503, network):

```ts
const mimo = new MiMo({
  maxRetries: 3,      // default: 3
  timeout: 300_000,   // default: 5 minutes
});
```

### Retry Strategy

1. **Rate limit (429):** Waits for `Retry-After` header, or exponential backoff
2. **Server errors (500, 503):** Exponential backoff with jitter
3. **Network errors:** Exponential backoff with jitter

Backoff formula: `base × 2^attempt + random jitter`, where `base = 1000ms`.

### Disable Retries

```ts
const mimo = new MiMo({ maxRetries: 0 });
```

## Error Properties

Every `MiMoError` has:

```ts
error.status;      // HTTP status code (0 for network errors)
error.message;     // Human-readable error message
error.headers;     // Response headers
error.requestId;   // X-Request-Id header (if present)
error.error;       // Parsed error body: { message, type, code }
```

## `isRetryable` Utility

Check if an error is worth retrying:

```ts
import { isRetryable } from "mimo-api";

if (isRetryable(error)) {
  await delay(1000);
  // retry...
}
```

## Troubleshooting

### 401 — Authentication Fails

- Check `MIMO_API_KEY` env var is set
- If using Token Plan, ensure you're using the correct base URL and key
- Keys from pay-as-you-go and Token Plan are **not interchangeable**

### 400 — Invalid Request

Common causes:
- Missing required `messages` array
- Invalid `model` name
- `reasoning_content` not passed back in multi-turn tool calls with thinking enabled
- Parameter out of range (e.g., `temperature > 1.5`)

### 429 — Rate Limit

- Default: **100 RPM**, **10M TPM** per model
- Implement exponential backoff in your code
- Or upgrade your Token Plan

### 421 — Content Filter

- Avoid unsafe or sensitive content
- Adjust your prompt
- MiMo's safety system is aggressive — rephrase if needed
