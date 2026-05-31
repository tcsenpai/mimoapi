# Text-to-Speech (TTS)

MiMo's TTS models generate speech from text. Three modes: **built-in voices**, **voice design**, and **voice cloning**.

## Models

| Model | Use Case |
|---|---|
| `mimo-v2.5-tts` | Built-in high-quality voices |
| `mimo-v2.5-tts-voicedesign` | Create custom voices from text descriptions |
| `mimo-v2.5-tts-voiceclone` | Clone any voice from an audio sample |
| `mimo-v2-tts` | Legacy — built-in voices only |

## Built-in Voices

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-tts",
  messages: [
    // Optional: style instructions
    { role: "user", content: "Speak in a cheerful, energetic tone." },
    // Required: text to synthesize goes in the assistant message
    { role: "assistant", content: "Hello! Welcome to MiMo, your AI assistant!" },
  ],
  audio: {
    format: "wav",         // "wav" | "mp3" | "pcm" | "pcm16"
    voice: "Chloe",        // see voice list below
  },
});

// Decode the audio
const audioData = completion.choices[0].message.audio?.data; // base64
const buffer = Buffer.from(audioData!, "base64");
fs.writeFileSync("output.wav", buffer);
```

### Voice List

| Voice | ID | Language | Gender |
|---|---|---|---|
| MiMo Default | `mimo_default` | Auto (cluster-dependent) | — |
| 冰糖 | `冰糖` | Chinese | Female |
| 茉莉 | `茉莉` | Chinese | Female |
| 苏打 | `苏打` | Chinese | Male |
| 白桦 | `白桦` | Chinese | Male |
| Mia | `Mia` | English | Female |
| Chloe | `Chloe` | English | Female |
| Milo | `Milo` | English | Male |
| Dean | `Dean` | English | Male |

## Voice Design

Create a custom voice from a text description — no audio sample needed.

```ts
const completion = await mimo.openai.create({
  model: "mimo-v2.5-tts-voicedesign",
  messages: [
    // Voice description goes in the user message
    { role: "user", content: "A warm, middle-aged female narrator with a gentle British accent." },
    // Text to synthesize
    { role: "assistant", content: "Once upon a time, in a land far away..." },
  ],
  audio: {
    format: "wav",
    // Optional: auto-optimize the broadcast text
    optimize_text_preview: true,
  },
});

// If optimize_text_preview is true, the optimized text is returned:
console.log(completion.choices[0].message.final_text_preview);
```

### `optimize_text_preview`

When `true`:
- The `assistant` message is **optional** — MiMo generates text to synthesize automatically
- The final polished text is returned in `message.final_text_preview`

```ts
// Auto-generate text from voice description only
const completion = await mimo.openai.create({
  model: "mimo-v2.5-tts-voicedesign",
  messages: [
    { role: "user", content: "A young male tone." },
  ],
  audio: { format: "wav", optimize_text_preview: true },
});
```

### Writing Voice Design Prompts

Cover these dimensions for best results:

| Dimension | Example |
|---|---|
| Gender & age | "young woman in her mid-20s" |
| Voice / texture | "deep and gravelly", "silky and magnetic" |
| Mood / tone | "warm and confident", "gentle but weary" |
| Speed / rhythm | "slow and deliberate", "fast like a machine gun" |
| Role / character | "narrator", "podcast host", "late-night radio DJ" |
| Scene | "narrating a nature documentary" |
| Era | "1940s film noir" |

## Voice Cloning

Clone any voice from an audio sample.

```ts
const sampleBase64 = fs.readFileSync("sample.wav", "base64");
const dataUri = `data:audio/wav;base64,${sampleBase64}`;

const completion = await mimo.openai.create({
  model: "mimo-v2.5-tts-voiceclone",
  messages: [
    { role: "user", content: "" },  // can be empty or contain style instructions
    { role: "assistant", content: "This is a test of voice cloning." },
  ],
  audio: {
    format: "wav",
    voice: dataUri,  // base64 audio sample with MIME prefix
  },
});
```

### Sample Requirements

- Format: MP3 or WAV
- Max size: **10 MB** (base64-encoded)
- Prefix: `data:{MIME_TYPE};base64,{BASE64_AUDIO}`
  - `audio/mpeg` for MP3
  - `audio/wav` for WAV

## Style Control

### Natural Language

Put style instructions in the `user` message:

```ts
{ role: "user", content: "Speak in a whisper, slowly, with a hint of mystery." }
```

### Audio Tags

Put audio tags in the `assistant` message text:

```ts
{ role: "assistant", content: "(cheerful) Hello there! (laughing) What a wonderful day!" }
```

**Supported tags:**

| Category | Examples |
|---|---|
| Basic emotions | happy, sad, angry, calm, excited |
| Complex emotions | melancholy, relieved, guilty, tired |
| Tone | gentle, cold, lively, playful, deep |
| Timbre | magnetic, mellow, clear, hoarse, elegant |
| Character | 大姐姐声音, 叔叔声音 |
| Dialect | 东北方言, 四川方言, 粤语 |
| Singing | `(唱歌)歌词内容` |
| Non-verbal | `[叹气]`, `[笑]`, `[深吸一口气]` |

## Audio Formats

| Format | Use Case |
|---|---|
| `wav` | Default. Highest quality, larger files |
| `mp3` | Compressed, smaller files |
| `pcm` / `pcm16` | Raw PCM16. Required for streaming TTS |

## Streaming TTS

```ts
const stream = await mimo.openai.createStream({
  model: "mimo-v2.5-tts",
  messages: [
    { role: "user", content: "Speak cheerfully." },
    { role: "assistant", content: "Hello! Welcome to MiMo!" },
  ],
  audio: { format: "pcm16", voice: "Chloe" },
});

const chunks: Buffer[] = [];
for await (const chunk of stream) {
  const audioChunk = chunk.choices[0]?.delta?.audio?.data;
  if (audioChunk) chunks.push(Buffer.from(audioChunk, "base64"));
}

const fullAudio = Buffer.concat(chunks);
// fullAudio is 24kHz PCM16LE mono
```

**Note:** Low-latency streaming is not yet available. Streaming TTS currently returns the full result in one chunk.
