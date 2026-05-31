# Getting Started

## Install

```bash
npm install mimo-api
# or
pnpm add mimo-api
# or
yarn add mimo-api
# or
bun add mimo-api
```

## Get an API Key

1. Go to [platform.xiaomimimo.com](https://platform.xiaomimimo.com)
2. Sign up / log in
3. Navigate to **Console → API Keys**
4. Create a key

## Set the API Key

**Option A:** Environment variable (recommended)

```bash
export MIMO_API_KEY="your-api-key"
```

**Option B:** Pass directly

```ts
import { MiMo } from "mimo-api";
const mimo = new MiMo({ apiKey: "your-api-key" });
```

## First Call

```ts
import { MiMo } from "mimo-api";

const mimo = new MiMo(); // reads MIMO_API_KEY from env

const reply = await mimo.chat("Hello! Who are you?");
console.log(reply);
```

## First Stream

```ts
for await (const token of mimo.chatStream("Write a haiku about code")) {
  process.stdout.write(token);
}
```

## TypeScript

All types are exported from the package root:

```ts
import type {
  ChatCompletion,
  ChatCompletionRequest,
  Message,
  MiMoModel,
  Tool,
  // ...etc
} from "mimo-api";
```

No `@types/mimo-api` needed — types are built in.

## Next Steps

- [OpenAI-Compatible API](./openai-compat.md) — full control over requests
- [Multimodal Input](./multimodal.md) — images, video, audio
- [Text-to-Speech](./tts.md) — generate speech
- [Function Calling](./function-calling.md) — tools and agents
