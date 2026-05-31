import type { ChatCompletionChunk } from "./types.js";

// ──────────────────────────────────────────────────────────────────────────────
// SSE Parser
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Parse a `text/event-stream` response into an async iterable of typed chunks.
 *
 * Handles the SSE wire format (`data: ...\n\n`), the `[DONE]` sentinel,
 * partial line buffering, and backpressure via the ReadableStream API.
 */
export class StreamDecoder {
  private buffer = "";

  /**
   * Feed raw bytes from the fetch Response body and yield parsed JSON chunks.
   */
  async *decode(
    body: ReadableStream<Uint8Array>,
  ): AsyncGenerator<ChatCompletionChunk, void, undefined> {
    const reader = body.getReader();
    const decoder = new TextDecoder();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        this.buffer += decoder.decode(value, { stream: true });

        // Process complete SSE events (separated by \n\n)
        const parts = this.buffer.split("\n\n");
        // Keep the last (possibly incomplete) part
        this.buffer = parts.pop()!;

        for (const part of parts) {
          const chunk = this.parseSSEBlock(part);
          if (chunk !== undefined) yield chunk;
        }
      }

      // Flush remaining buffer
      if (this.buffer.trim()) {
        const chunk = this.parseSSEBlock(this.buffer);
        if (chunk !== undefined) yield chunk;
      }
    } finally {
      reader.releaseLock();
    }
  }

  private parseSSEBlock(block: string): ChatCompletionChunk | undefined {
    let eventType = "message";
    let dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event: ")) {
        eventType = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        dataLines.push(line.slice(6));
      } else if (line.startsWith("data:")) {
        // Edge case: no space after colon
        dataLines.push(line.slice(5));
      }
    }

    if (dataLines.length === 0) return undefined;

    const data = dataLines.join("\n");

    // SSE spec: [DONE] signals end of stream
    if (data.trim() === "[DONE]") return undefined;

    // Ignore non-data events (ping, etc.)
    if (eventType !== "message" && eventType !== "") return undefined;

    try {
      return JSON.parse(data) as ChatCompletionChunk;
    } catch {
      // Malformed JSON — skip silently
      return undefined;
    }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Anthropic SSE Parser
// ──────────────────────────────────────────────────────────────────────────────

import type { Anthropic } from "./types.js";

/**
 * Parse an Anthropic-format SSE stream into typed events.
 */
export class AnthropicStreamDecoder {
  private buffer = "";

  async *decode(
    body: ReadableStream<Uint8Array>,
  ): AsyncGenerator<Anthropic.StreamEvent, void, undefined> {
    const reader = body.getReader();
    const decoder = new TextDecoder();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        this.buffer += decoder.decode(value, { stream: true });

        const parts = this.buffer.split("\n\n");
        this.buffer = parts.pop()!;

        for (const part of parts) {
          const event = this.parseSSEBlock(part);
          if (event !== undefined) yield event;
        }
      }

      if (this.buffer.trim()) {
        const event = this.parseSSEBlock(this.buffer);
        if (event !== undefined) yield event;
      }
    } finally {
      reader.releaseLock();
    }
  }

  private parseSSEBlock(block: string): Anthropic.StreamEvent | undefined {
    let eventType = "";
    let dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event: ")) {
        eventType = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        dataLines.push(line.slice(6));
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5));
      }
    }

    if (dataLines.length === 0 || !eventType) return undefined;

    const data = dataLines.join("\n");

    try {
      const parsed = JSON.parse(data);
      // Inject the event type if not present in the JSON
      if (!parsed.type) parsed.type = eventType;
      return parsed as Anthropic.StreamEvent;
    } catch {
      return undefined;
    }
  }
}
