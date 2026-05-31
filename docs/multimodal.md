# Multimodal Input

MiMo supports **image**, **video**, and **audio** input on the `mimo-v2.5` and `mimo-v2-omni` models.

All multimodal content is passed via the `content` array in a user message.

## Image Understanding

### URL Input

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

### Base64 Input

```ts
const base64 = fs.readFileSync("photo.jpg", "base64");
const dataUri = `data:image/jpeg;base64,${base64}`;

const completion = await mimo.openai.create({
  model: "mimo-v2.5",
  messages: [{
    role: "user",
    content: [
      { type: "image_url", image_url: { url: dataUri } },
      { type: "text", text: "Describe this image" },
    ],
  }],
});
```

### Detail Level

Control how the model processes the image:

```ts
{ type: "image_url", image_url: { url: "...", detail: "high" } }
// detail: "auto" | "low" | "high"
```

### Multiple Images

```ts
{
  role: "user",
  content: [
    { type: "image_url", image_url: { url: "https://example.com/img1.jpg" } },
    { type: "image_url", image_url: { url: "https://example.com/img2.jpg" } },
    { type: "text", text: "Compare these two images" },
  ],
}
```

### Limits

- Max file size: **50 MB** per image
- Formats: PNG, JPEG, GIF, WebP
- Supported models: `mimo-v2.5`, `mimo-v2-omni`

## Video Understanding

### URL Input

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5",
  messages: [{
    role: "user",
    content: [
      {
        type: "video_url",
        video_url: { url: "https://example.com/clip.mp4" },
        fps: 2,                    // frames per second to sample (optional)
        media_resolution: "default", // "default" | "low" | "high" (optional)
      },
      { type: "text", text: "Describe what happens in this video" },
    ],
  }],
});
```

### Base64 Input

```ts
const base64 = fs.readFileSync("clip.mp4", "base64");
const dataUri = `data:video/mp4;base64,${base64}`;

{
  type: "video_url",
  video_url: { url: dataUri },
}
```

### Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `fps` | `number` | — | Frames per second to sample. Lower = fewer frames, faster processing |
| `media_resolution` | `"default" \| "low" \| "high"` | `"default"` | Resolution of sampled frames |

### Limits

- Supported models: `mimo-v2.5`, `mimo-v2-omni`
- Usage returns `video_tokens` in `usage.prompt_tokens_details`

## Audio Understanding

### URL Input

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5",
  messages: [{
    role: "user",
    content: [
      {
        type: "input_audio",
        input_audio: {
          data: "https://example.com/audio.wav",
          format: "wav",  // optional: "wav" | "mp3"
        },
      },
      { type: "text", text: "Transcribe and describe this audio" },
    ],
  }],
});
```

### Base64 Input

```ts
const base64 = fs.readFileSync("audio.mp3", "base64");

{
  type: "input_audio",
  input_audio: {
    data: base64,
    format: "mp3",
  },
}
```

### Limits

- Max file size: **100 MB** per audio file
- Formats: WAV, MP3
- Supported models: `mimo-v2.5`, `mimo-v2-omni`
- Usage returns `audio_tokens` in `usage.prompt_tokens_details`

## Usage Tracking

Multimodal inputs break down token usage by type:

```ts
const usage = completion.usage;
console.log(usage.prompt_tokens_details?.image_tokens);  // image tokens
console.log(usage.prompt_tokens_details?.video_tokens);  // video tokens
console.log(usage.prompt_tokens_details?.audio_tokens);  // audio tokens
```

## In the Anthropic API

Multimodal input also works via the Anthropic-compatible endpoint:

```ts
// Image
const message = await mimo.anthropic.create({
  model: "mimo-v2.5",
  max_tokens: 1024,
  messages: [{
    role: "user",
    content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64 } },
      { type: "text", text: "What's this?" },
    ],
  }],
});
```
