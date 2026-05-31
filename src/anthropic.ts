import { HTTPClient } from "./client.js";
import { AnthropicStreamDecoder } from "./streaming.js";
import type { Anthropic, MiMoConfig, MiMoModel } from "./types.js";

// ──────────────────────────────────────────────────────────────────────────────
// Messages — Anthropic-compatible endpoint
// ──────────────────────────────────────────────────────────────────────────────

const PATH = "/anthropic/v1/messages";

/**
 * Anthropic-compatible messages resource.
 *
 * Provides both one-shot and streaming interfaces for the MiMo
 * `/anthropic/v1/messages` endpoint.
 *
 * @example
 * ```ts
 * const mimo = new MiMoMessages({ apiKey: "..." });
 *
 * // One-shot
 * const res = await mimo.create({
 *   model: "mimo-v2.5-pro",
 *   max_tokens: 1024,
 *   messages: [{ role: "user", content: "Hello!" }],
 * });
 * console.log(res.content[0].text);
 *
 * // Streaming
 * const stream = await mimo.createStream({
 *   model: "mimo-v2.5-pro",
 *   max_tokens: 1024,
 *   messages: [{ role: "user", content: "Hello!" }],
 * });
 * for await (const event of stream) {
 *   if (event.type === "content_block_delta") {
 *     if (event.delta.type === "text_delta") process.stdout.write(event.delta.text);
 *   }
 * }
 * ```
 */
export class MiMoMessages {
  private client: HTTPClient;
  private defaultModel: MiMoModel;

  constructor(config: MiMoConfig) {
    this.client = new HTTPClient(config);
    this.defaultModel = config.model ?? "mimo-v2.5-pro";
  }

  /**
   * Create a message (non-streaming).
   */
  async create(request: Partial<Anthropic.MessageRequest> & { messages: Anthropic.MessageParam[]; max_tokens?: number }): Promise<Anthropic.Message> {
    const body = this.buildBody(request, false);
    return this.client.requestJSON<Anthropic.Message>("POST", PATH, body);
  }

  /**
   * Create a streaming message.
   *
   * Returns an async iterable of SSE events from the Anthropic-compatible endpoint.
   *
   * @example
   * ```ts
   * const stream = await messages.createStream({ messages, max_tokens: 1024 });
   * for await (const event of stream) {
   *   if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
   *     process.stdout.write(event.delta.text);
   *   }
   * }
   * ```
   */
  async createStream(
    request: Partial<Anthropic.MessageRequest> & { messages: Anthropic.MessageParam[]; max_tokens?: number },
  ): Promise<AsyncIterable<Anthropic.StreamEvent>> {
    const body = this.buildBody(request, true);
    const response = await this.client.request("POST", PATH, body);

    if (!response.body) {
      throw new Error("Response body is null — streaming is not supported in this environment.");
    }

    const decoder = new AnthropicStreamDecoder();
    return decoder.decode(response.body);
  }

  /**
   * Convenience: collect a full streaming response into a single
   * `Anthropic.Message` object.
   */
  async createStreamAndCollect(
    request: Partial<Anthropic.MessageRequest> & { messages: Anthropic.MessageParam[]; max_tokens?: number },
  ): Promise<Anthropic.Message & { events: Anthropic.StreamEvent[] }> {
    const events: Anthropic.StreamEvent[] = [];
    let id = "";
    let model = "";
    let stopReason: string | null = null;
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens: number | null = null;

    // Content blocks being assembled
    const blocks: Anthropic.ContentBlock[] = [];
    let currentBlockIndex = -1;

    const stream = await this.createStream(request);
    for await (const event of stream) {
      events.push(event);

      switch (event.type) {
        case "message_start": {
          const msg = event.message;
          id = msg.id;
          model = msg.model;
          inputTokens = msg.usage.input_tokens;
          outputTokens = msg.usage.output_tokens;
          cacheReadTokens = msg.usage.cache_read_input_tokens ?? null;
          break;
        }
        case "content_block_start": {
          currentBlockIndex = event.index;
          blocks[currentBlockIndex] = { ...event.content_block } as Anthropic.ContentBlock;
          // Initialize text/thinking to empty string for accumulation
          if (blocks[currentBlockIndex].type === "text") {
            (blocks[currentBlockIndex] as { type: "text"; text: string }).text = "";
          } else if (blocks[currentBlockIndex].type === "thinking") {
            (blocks[currentBlockIndex] as { type: "thinking"; thinking: string }).thinking = "";
          } else if (blocks[currentBlockIndex].type === "tool_use") {
            (blocks[currentBlockIndex] as { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }).input = {};
          }
          break;
        }
        case "content_block_delta": {
          const block = blocks[currentBlockIndex];
          if (!block) break;

          if (event.delta.type === "text_delta" && block.type === "text") {
            (block as { type: "text"; text: string }).text += event.delta.text;
          } else if (event.delta.type === "thinking_delta" && block.type === "thinking") {
            (block as { type: "thinking"; thinking: string }).thinking += event.delta.thinking;
          } else if (event.delta.type === "input_json_delta" && block.type === "tool_use") {
            // Accumulate partial JSON — caller must parse when complete
            const existing = (block as { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }).input;
            try {
              const partial = JSON.parse(event.delta.partial_json);
              Object.assign(existing, partial);
            } catch {
              // Partial JSON not yet parseable — ignore
            }
          }
          break;
        }
        case "message_delta": {
          stopReason = event.delta.stop_reason;
          if (event.usage) {
            outputTokens = event.usage.output_tokens;
          }
          break;
        }
        case "content_block_stop":
        case "message_stop":
          break;
      }
    }

    return {
      id,
      type: "message",
      role: "assistant",
      model,
      stop_reason: stopReason as Anthropic.Message["stop_reason"],
      content: blocks,
      usage: {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cache_read_input_tokens: cacheReadTokens,
      },
      events,
    };
  }

  // ────────────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────────────

  private buildBody(
    request: Partial<Anthropic.MessageRequest> & { messages: Anthropic.MessageParam[]; max_tokens?: number },
    stream: boolean,
  ): Anthropic.MessageRequest {
    return {
      model: request.model ?? this.defaultModel,
      messages: request.messages,
      max_tokens: request.max_tokens ?? 4096,
      stream,
      ...(request.system !== undefined && { system: request.system }),
      ...(request.temperature !== undefined && { temperature: request.temperature }),
      ...(request.top_p !== undefined && { top_p: request.top_p }),
      ...(request.stop_sequences !== undefined && { stop_sequences: request.stop_sequences }),
      ...(request.thinking && { thinking: request.thinking }),
      ...(request.tools && { tools: request.tools }),
      ...(request.tool_choice && { tool_choice: request.tool_choice }),
    };
  }
}
