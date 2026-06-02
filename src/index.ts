// ──────────────────────────────────────────────────────────────────────────────
// mimo-api — TypeScript SDK for the Xiaomi MiMo Platform
// ──────────────────────────────────────────────────────────────────────────────

import { HTTPClient } from "./client.js";
import { MiMoChatCompletions } from "./openai.js";
import { MiMoMessages } from "./anthropic.js";
import type {
  ChatCompletion,
  ChatCompletionChunk,
  ChatCompletionRequest,
  Message,
  MiMoConfig,
  MiMoModel,
  ThinkingConfig,
} from "./types.js";

// ──────────────────────────────────────────────────────────────────────────────
// MiMo — Primary Client
// ──────────────────────────────────────────────────────────────────────────────

/**
 * **mimo-api** — the SOTA TypeScript client for the Xiaomi MiMo Platform API.
 *
 * Unofficial, open-source, and community-built. Not affiliated with Xiaomi.
 *
 * Supports both the **OpenAI-compatible** (`/v1/chat/completions`) and
 * **Anthropic-compatible** (`/anthropic/v1/messages`) endpoints, plus
 * convenience methods for common tasks.
 *
 * @example
 * ```ts
 * import { MiMo } from "mimo-api";
 *
 * const mimo = new MiMo({ apiKey: process.env.MIMO_API_KEY });
 *
 * // Quick chat
 * const reply = await mimo.chat("What is the meaning of life?");
 * console.log(reply);
 *
 * // Streaming
 * for await (const token of mimo.chatStream("Tell me a story")) {
 *   process.stdout.write(token);
 * }
 *
 * // Full control via OpenAI-compatible endpoint
 * const completion = await mimo.openai.create({
 *   model: "mimo-v2.5-pro",
 *   messages: [{ role: "user", content: "Hello!" }],
 *   thinking: { type: "enabled" },
 * });
 *
 * // Full control via Anthropic-compatible endpoint
 * const message = await mimo.anthropic.create({
 *   model: "mimo-v2.5-pro",
 *   max_tokens: 1024,
 *   messages: [{ role: "user", content: "Hello!" }],
 * });
 * ```
 */
export class MiMo {
  /** OpenAI-compatible chat completions resource. */
  readonly openai: MiMoChatCompletions;

  /** Anthropic-compatible messages resource. */
  readonly anthropic: MiMoMessages;

  private config: MiMoConfig;
  private _client: HTTPClient;

  constructor(config: MiMoConfig = {}) {
    this.config = config;
    this._client = new HTTPClient(config);
    this.openai = new MiMoChatCompletions(config);
    this.anthropic = new MiMoMessages(config);
  }

  // ────────────────────────────────────────────────────────────────────────
  // Convenience: quick chat
  // ────────────────────────────────────────────────────────────────────────

  /**
   * Send a simple text message and get back the full response text.
   *
   * This is the fastest way to interact with MiMo for single-turn conversations.
   *
   * @param message - The user message (string or message object).
   * @param options - Optional overrides (model, temperature, etc.).
   * @returns The assistant's reply as a string.
   *
   * @example
   * ```ts
   * const reply = await mimo.chat("Explain quantum computing in one paragraph");
   * ```
   */
  async chat(
    message: string | Message[],
    options?: {
      model?: MiMoModel;
      system?: string;
      temperature?: number;
      topP?: number;
      maxTokens?: number;
      thinking?: ThinkingConfig;
    },
  ): Promise<string> {
    const messages = this.buildMessages(message, options?.system);
    const completion = await this.openai.create({
      model: options?.model,
      messages,
      temperature: options?.temperature,
      top_p: options?.topP,
      max_completion_tokens: options?.maxTokens,
      thinking: options?.thinking,
    });

    return completion.choices[0]?.message?.content ?? "";
  }

  /**
   * Send a message and stream back tokens as an async iterable of strings.
   *
   * @param message - The user message (string or message array).
   * @param options - Optional overrides.
   * @yields Individual content tokens as they arrive.
   *
   * @example
   * ```ts
   * for await (const token of mimo.chatStream("Write a haiku")) {
   *   process.stdout.write(token);
   * }
   * ```
   */
  async *chatStream(
    message: string | Message[],
    options?: {
      model?: MiMoModel;
      system?: string;
      temperature?: number;
      topP?: number;
      maxTokens?: number;
      thinking?: ThinkingConfig;
    },
  ): AsyncGenerator<string, void, undefined> {
    const messages = this.buildMessages(message, options?.system);
    const stream = await this.openai.createStream({
      model: options?.model,
      messages,
      temperature: options?.temperature,
      top_p: options?.topP,
      max_completion_tokens: options?.maxTokens,
      thinking: options?.thinking,
    });

    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta?.content;
      if (text) yield text;
    }
  }

  /**
   * Send a message and stream back reasoning tokens followed by content tokens.
   *
   * Useful when thinking mode is enabled — you get both the model's chain of
   * thought and its final answer as separate streams.
   *
   * @param message - The user message.
   * @param options - Optional overrides (model defaults to thinking-enabled).
   * @yields Objects with `{ type: "reasoning" | "content", text: string }`.
   *
   * @example
   * ```ts
   * for await (const part of mimo.chatStreamWithReasoning("Solve: 2x+5=15")) {
   *   if (part.type === "reasoning") console.log(`💭 ${part.text}`);
   *   else process.stdout.write(part.text);
   * }
   * ```
   */
  async *chatStreamWithReasoning(
    message: string | Message[],
    options?: {
      model?: MiMoModel;
      system?: string;
      temperature?: number;
      topP?: number;
      maxTokens?: number;
      thinking?: ThinkingConfig;
    },
  ): AsyncGenerator<{ type: "reasoning" | "content"; text: string }, void, undefined> {
    const messages = this.buildMessages(message, options?.system);
    const stream = await this.openai.createStream({
      model: options?.model,
      messages,
      temperature: options?.temperature,
      top_p: options?.topP,
      max_completion_tokens: options?.maxTokens,
      thinking: options?.thinking ?? { type: "enabled" },
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (!delta) continue;

      if (delta.reasoning_content) {
        yield { type: "reasoning", text: delta.reasoning_content };
      }
      if (delta.content) {
        yield { type: "content", text: delta.content };
      }
    }
  }

  // ────────────────────────────────────────────────────────────────────────
  // Convenience: tool calling loop
  // ────────────────────────────────────────────────────────────────────────

  /**
   * Run an agentic tool-calling loop. The model will call tools, you execute
   * them, and the loop continues until the model produces a final text response.
   *
   * @param messages - Initial messages (user prompt, system prompt, etc.).
   * @param tools - Tool definitions available to the model.
   * @param executeTool - Async function that executes a tool call and returns the result.
   * @param options - Optional overrides.
   * @returns The final assistant message content.
   *
   * @example
   * ```ts
   * const result = await mimo.chatWithTools(
   *   [{ role: "user", content: "What's the weather in Tokyo?" }],
   *   [{
   *     type: "function",
   *     function: {
   *       name: "get_weather",
   *       description: "Get current weather for a city",
   *       parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
   *     },
   *   }],
   *   async (call) => {
   *     if (call.function.name === "get_weather") {
   *       const { city } = JSON.parse(call.function.arguments);
   *       return JSON.stringify({ city, temp: "22°C", condition: "Sunny" });
   *     }
   *     throw new Error(`Unknown tool: ${call.function.name}`);
   *   },
   * );
   * ```
   */
  async chatWithTools(
    messages: Message[],
    tools: ChatCompletionRequest["tools"],
    executeTool: (call: { id: string; function: { name: string; arguments: string } }) => Promise<string>,
    options?: {
      model?: MiMoModel;
      system?: string;
      temperature?: number;
      maxTokens?: number;
      maxIterations?: number;
      thinking?: ThinkingConfig;
    },
  ): Promise<string> {
    const allMessages = this.buildMessages(messages, options?.system);
    const maxIterations = options?.maxIterations ?? 10;

    for (let i = 0; i < maxIterations; i++) {
      const completion = await this.openai.create({
        model: options?.model,
        messages: allMessages,
        tools,
        temperature: options?.temperature,
        max_completion_tokens: options?.maxTokens,
        thinking: options?.thinking,
      });

      const choice = completion.choices[0];
      if (!choice) throw new Error("No choices returned from the model");

      const msg = choice.message;

      // If the model wants to call tools
      if (msg.tool_calls && msg.tool_calls.length > 0) {
        // Add the assistant message with tool calls
        allMessages.push({
          role: "assistant",
          content: msg.content,
          reasoning_content: msg.reasoning_content,
          tool_calls: msg.tool_calls,
        });

        // Execute each tool call and add results
        for (const toolCall of msg.tool_calls) {
          try {
            const result = await executeTool(toolCall);
            allMessages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: result,
            });
          } catch (error) {
            allMessages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: `Error: ${error instanceof Error ? error.message : String(error)}`,
            });
          }
        }

        continue; // Next iteration
      }

      // Final text response
      return msg.content ?? "";
    }

    throw new Error(`Tool calling loop exceeded ${maxIterations} iterations`);
  }

  // ────────────────────────────────────────────────────────────────────────
  // Convenience: usage & limits
  // ────────────────────────────────────────────────────────────────────────

  /**
   * Check API key validity and get token usage from a minimal request.
   *
   * Sends a tiny prompt ("hi") to the API and returns the usage breakdown.
   * Useful for verifying your API key works and estimating costs.
   *
   * @param model - Model to test against. Defaults to the client's default model.
   * @returns Token usage from a minimal request.
   *
   * @example
   * ```ts
   * const usage = await mimo.checkUsage();
   * console.log(`Prompt: ${usage.prompt_tokens}, Completion: ${usage.completion_tokens}`);
   * console.log(`API key valid: ${usage.ok}`);
   * ```
   */
  async checkUsage(model?: MiMoModel): Promise<{
    ok: boolean;
    model: string;
    usage: import("./types.js").Usage;
  }> {
    const completion = await this.openai.create({
      model,
      messages: [{ role: "user", content: "hi" }],
      max_completion_tokens: 1,
    });

    return {
      ok: true,
      model: completion.model,
      usage: completion.usage ?? {
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
      },
    };
  }

  /**
   * Get rate limit and context window info for all MiMo models.
   *
   * Returns static data from the MiMo platform docs — useful for display,
   * cost estimation, or choosing the right model for a task.
   *
   * @returns Model info including rate limits, context windows, and capabilities.
   *
   * @example
   * ```ts
   * const limits = mimo.limits();
   * for (const [id, info] of Object.entries(limits.models)) {
   *   console.log(`${id}: ${info.contextLength} ctx, ${info.rpm} RPM`);
   * }
   * ```
   */
  limits(): {
    rpm: number;
    tpm: number;
    models: Record<string, {
      contextLength: number;
      maxOutput: number;
      category: string;
      capabilities: string[];
    }>;
  } {
    return {
      rpm: 100,
      tpm: 10_000_000,
      models: {
        "mimo-v2.5-pro": {
          contextLength: 1_000_000,
          maxOutput: 131_072,
          category: "Text Generation — Reasoning",
          capabilities: ["text", "thinking", "streaming", "function-calling", "structured-output", "web-search"],
        },
        "mimo-v2.5": {
          contextLength: 1_000_000,
          maxOutput: 131_072,
          category: "Multimodal — Full Modal Understanding",
          capabilities: ["text", "image", "video", "audio", "thinking", "streaming", "function-calling", "structured-output", "web-search"],
        },
        "mimo-v2-flash": {
          contextLength: 256_000,
          maxOutput: 65_536,
          category: "Text Generation — Fast",
          capabilities: ["text", "thinking", "streaming", "function-calling", "structured-output", "web-search"],
        },
        "mimo-v2.5-tts": {
          contextLength: 8_192,
          maxOutput: 8_192,
          category: "Speech Synthesis",
          capabilities: ["tts", "built-in-voices", "style-control"],
        },
        "mimo-v2.5-tts-voiceclone": {
          contextLength: 8_192,
          maxOutput: 8_192,
          category: "Speech Synthesis — Voice Cloning",
          capabilities: ["tts", "voice-cloning"],
        },
        "mimo-v2.5-tts-voicedesign": {
          contextLength: 8_192,
          maxOutput: 8_192,
          category: "Speech Synthesis — Voice Design",
          capabilities: ["tts", "voice-design", "optimize-text-preview"],
        },
        "mimo-v2-tts": {
          contextLength: 8_192,
          maxOutput: 8_192,
          category: "Speech Synthesis (Legacy)",
          capabilities: ["tts", "built-in-voices"],
        },
      },
    };
  }

  // ────────────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────────────

  private buildMessages(message: string | Message[], system?: string): Message[] {
    const messages: Message[] = [];

    if (system) {
      messages.push({ role: "system", content: system });
    }

    if (typeof message === "string") {
      messages.push({ role: "user", content: message });
    } else {
      messages.push(...message);
    }

    return messages;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Re-exports
// ──────────────────────────────────────────────────────────────────────────────

// Types
export type {
  MiMoConfig,
  MiMoModel,
  // OpenAI-compatible
  ChatCompletionRequest,
  ChatCompletion,
  ChatCompletionChunk,
  Message,
  DeveloperMessage,
  SystemMessage,
  UserMessage,
  AssistantMessage,
  ToolMessage,
  ContentPart,
  Choice,
  ChoiceMessage,
  ChoiceChunk,
  ChoiceDelta,
  Usage,
  Tool,
  WebSearchTool,
  ToolCall,
  ToolChoice,
  FunctionDefinition,
  // Audio / TTS
  AudioConfig,
  AudioFormat,
  AudioResponse,
  TTSVoice,
  MiMoV2TTSVoice,
  MiMoV2_5TTSVoice,
  // Thinking
  ThinkingConfig,
  // Response format
  ResponseFormat,
  ResponseFormatText,
  ResponseFormatJSONObject,
  ResponseFormatJSONSchema,
  // Web search
  WebSearchAnnotation,
  // Anthropic-compatible
  Anthropic,
  // Error
  MiMoErrorResponse,
} from "./types.js";

// Resource classes
export { MiMoChatCompletions } from "./openai.js";
export { MiMoMessages } from "./anthropic.js";

// Error classes
export {
  MiMoError,
  BadRequestError,
  AuthenticationError,
  InsufficientBalanceError,
  ForbiddenError,
  NotFoundError,
  ContentFilterError,
  RateLimitError,
  InternalServerError,
  ServiceUnavailableError,
  NetworkError,
  isRetryable,
} from "./errors.js";

// Default export for convenience: `import MiMo from "mimo-api"`
export { MiMo as default };
