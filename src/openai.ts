import { HTTPClient } from "./client.js";
import { StreamDecoder } from "./streaming.js";
import type {
  ChatCompletion,
  ChatCompletionChunk,
  ChatCompletionRequest,
  Message,
  MiMoConfig,
  MiMoModel,
  Tool,
  WebSearchTool,
} from "./types.js";

// ──────────────────────────────────────────────────────────────────────────────
// Chat Completions — OpenAI-compatible endpoint
// ──────────────────────────────────────────────────────────────────────────────

const PATH = "/v1/chat/completions";

/**
 * OpenAI-compatible chat completions resource.
 *
 * Provides both one-shot and streaming interfaces for the MiMo
 * `/v1/chat/completions` endpoint.
 *
 * @example
 * ```ts
 * const mimo = new MiMoChatCompletions({ apiKey: "..." });
 *
 * // One-shot
 * const res = await mimo.create({
 *   model: "mimo-v2.5-pro",
 *   messages: [{ role: "user", content: "Hello!" }],
 * });
 * console.log(res.choices[0].message.content);
 *
 * // Streaming
 * const stream = await mimo.createStream({
 *   model: "mimo-v2.5-pro",
 *   messages: [{ role: "user", content: "Hello!" }],
 * });
 * for await (const chunk of stream) {
 *   process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
 * }
 * ```
 */
export class MiMoChatCompletions {
  private client: HTTPClient;
  private defaultModel: MiMoModel;

  constructor(config: MiMoConfig) {
    this.client = new HTTPClient(config);
    this.defaultModel = config.model ?? "mimo-v2.5-pro";
  }

  /**
   * Create a chat completion (non-streaming).
   *
   * The request is sent to `POST /v1/chat/completions` with `stream: false`.
   */
  async create(request: Partial<ChatCompletionRequest> & { messages: Message[] }): Promise<ChatCompletion> {
    const body = this.buildBody(request, false);
    return this.client.requestJSON<ChatCompletion>("POST", PATH, body);
  }

  /**
   * Create a streaming chat completion.
   *
   * Returns an async iterable of `ChatCompletionChunk` objects. Each chunk
   * contains a `delta` with incremental content. The stream ends when the
   * server sends `[DONE]`.
   *
   * @example
   * ```ts
   * const stream = await chat.createStream({ messages });
   * for await (const chunk of stream) {
   *   const text = chunk.choices[0]?.delta?.content;
   *   if (text) process.stdout.write(text);
   * }
   * ```
   */
  async createStream(
    request: Partial<ChatCompletionRequest> & { messages: Message[] },
  ): Promise<AsyncIterable<ChatCompletionChunk>> {
    const body = this.buildBody(request, true);
    const response = await this.client.request("POST", PATH, body);

    if (!response.body) {
      throw new Error("Response body is null — streaming is not supported in this environment.");
    }

    const decoder = new StreamDecoder();
    return decoder.decode(response.body);
  }

  /**
   * Convenience: collect a full streaming response into a single
   * `ChatCompletion`-like object. Useful when you want the final result
   * but also need the streaming token-by-token behavior.
   */
  async createStreamAndCollect(
    request: Partial<ChatCompletionRequest> & { messages: Message[] },
  ): Promise<ChatCompletion & { chunks: ChatCompletionChunk[] }> {
    const chunks: ChatCompletionChunk[] = [];
    let content = "";
    let reasoningContent = "";
    let role: "assistant" = "assistant";
    let finishReason: string | null = null;
    let id = "";
    let created = 0;
    let model = "";
    let usage: ChatCompletion["usage"] = null;

    // Accumulate tool calls
    const toolCallsMap = new Map<number, { id: string; type: "function"; function: { name: string; arguments: string } }>();

    const stream = await this.createStream(request);
    for await (const chunk of stream) {
      chunks.push(chunk);
      const choice = chunk.choices[0];
      if (!choice) continue;

      id = chunk.id;
      created = chunk.created;
      model = chunk.model;
      if (chunk.usage) usage = chunk.usage;

      const d = choice.delta;
      if (d.role) role = d.role;
      if (d.content) content += d.content;
      if (d.reasoning_content) reasoningContent += d.reasoning_content;
      if (choice.finish_reason) finishReason = choice.finish_reason;

      if (d.tool_calls) {
        for (const tc of d.tool_calls) {
          const existing = toolCallsMap.get(tc.index);
          if (existing) {
            existing.function.arguments += tc.function.arguments ?? "";
            if (tc.id) existing.id = tc.id;
          } else {
            toolCallsMap.set(tc.index, {
              id: tc.id ?? "",
              type: "function",
              function: {
                name: tc.function.name ?? "",
                arguments: tc.function.arguments ?? "",
              },
            });
          }
        }
      }
    }

    const toolCalls = toolCallsMap.size > 0
      ? Array.from(toolCallsMap.entries())
          .sort(([a], [b]) => a - b)
          .map(([, v]) => v)
      : undefined;

    return {
      id,
      object: "chat.completion",
      created,
      model,
      choices: [
        {
          index: 0,
          message: {
            role,
            content: content || null,
            reasoning_content: reasoningContent || null,
            tool_calls: toolCalls ?? null,
          },
          finish_reason: finishReason,
        },
      ],
      usage,
      chunks,
    };
  }

  // ────────────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────────────

  private buildBody(
    request: Partial<ChatCompletionRequest> & { messages: Message[] },
    stream: boolean,
  ): ChatCompletionRequest {
    return {
      model: request.model ?? this.defaultModel,
      messages: request.messages,
      stream,
      ...(request.temperature !== undefined && { temperature: request.temperature }),
      ...(request.top_p !== undefined && { top_p: request.top_p }),
      ...(request.max_completion_tokens !== undefined && { max_completion_tokens: request.max_completion_tokens }),
      ...(request.stop !== undefined && { stop: request.stop }),
      ...(request.frequency_penalty !== undefined && { frequency_penalty: request.frequency_penalty }),
      ...(request.presence_penalty !== undefined && { presence_penalty: request.presence_penalty }),
      ...(request.response_format && { response_format: request.response_format }),
      ...(request.tools && { tools: request.tools as (Tool | WebSearchTool)[] }),
      ...(request.tool_choice !== undefined && { tool_choice: request.tool_choice }),
      ...(request.audio && { audio: request.audio }),
      ...(request.thinking && { thinking: request.thinking }),
      ...(request.user !== undefined && { user: request.user }),
    };
  }
}
