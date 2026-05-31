// ──────────────────────────────────────────────────────────────────────────────
// Model IDs
// ──────────────────────────────────────────────────────────────────────────────

/** All available MiMo model identifiers. */
export type MiMoModel =
  | "mimo-v2.5-pro"
  | "mimo-v2.5"
  | "mimo-v2.5-tts"
  | "mimo-v2.5-tts-voicedesign"
  | "mimo-v2.5-tts-voiceclone"
  | "mimo-v2-pro"
  | "mimo-v2-omni"
  | "mimo-v2-tts"
  | "mimo-v2-flash"
  | (string & {});

// ──────────────────────────────────────────────────────────────────────────────
// SDK Configuration
// ──────────────────────────────────────────────────────────────────────────────

export interface MiMoConfig {
  /** API key for authentication. Falls back to MIMO_API_KEY env var. */
  apiKey?: string;
  /** Base URL for the API. Defaults to https://api.xiaomimimo.com */
  baseURL?: string;
  /** Default model for all requests. Defaults to "mimo-v2.5-pro". */
  model?: MiMoModel;
  /** Default max completion tokens. */
  maxCompletionTokens?: number;
  /** Default sampling temperature (0–1.5). */
  temperature?: number;
  /** Default nucleus sampling threshold (0.01–1.0). */
  topP?: number;
  /** Request timeout in milliseconds. Defaults to 300_000 (5 min). */
  timeout?: number;
  /** Number of retries on transient errors. Defaults to 3. */
  maxRetries?: number;
  /** Custom fetch implementation (for testing or proxies). */
  fetch?: typeof globalThis.fetch;
  /** Custom headers sent with every request. */
  defaultHeaders?: Record<string, string>;
}

// ──────────────────────────────────────────────────────────────────────────────
// OpenAI-compatible types
// ──────────────────────────────────────────────────────────────────────────────

/** Content part for multimodal messages. */
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "auto" | "low" | "high" } }
  | { type: "input_audio"; input_audio: { data: string; format?: "wav" | "mp3" } }
  | { type: "video_url"; video_url: { url: string }; fps?: number; media_resolution?: "default" | "low" | "high" };

export interface DeveloperMessage {
  role: "developer";
  content: string | ContentPart[];
  name?: string;
}

export interface SystemMessage {
  role: "system";
  content: string | ContentPart[];
  name?: string;
}

export interface UserMessage {
  role: "user";
  content: string | ContentPart[];
  name?: string;
}

export interface AssistantMessage {
  role: "assistant";
  content?: string | null;
  /** Reasoning/thinking content from a previous turn. Must be passed back in multi-turn tool calls. */
  reasoning_content?: string | null;
  name?: string;
  tool_calls?: ToolCall[] | null;
  /** Audio data from a previous TTS response (for multi-turn audio). */
  audio?: { id: string } | null;
}

export interface ToolMessage {
  role: "tool";
  content: string;
  tool_call_id: string;
  name?: string;
}

export type Message =
  | DeveloperMessage
  | SystemMessage
  | UserMessage
  | AssistantMessage
  | ToolMessage;

// ──────────────────────────────────────────────────────────────────────────────
// Function Calling / Tools
// ──────────────────────────────────────────────────────────────────────────────

export interface FunctionDefinition {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  strict?: boolean;
}

export interface Tool {
  type: "function";
  function: FunctionDefinition;
}

export interface WebSearchTool {
  type: "web_search";
  web_search?: {
    /** Whether to enable web search. Defaults to true. */
    enabled?: boolean;
  };
}

export type ToolChoice = "auto" | "none" | "required" | string;

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Audio / TTS
// ──────────────────────────────────────────────────────────────────────────────

export type AudioFormat = "wav" | "mp3" | "pcm" | "pcm16";

export type MiMoV2TTSVoice = "mimo_default" | "default_en" | "default_zh";

export type MiMoV2_5TTSVoice =
  | "mimo_default"
  | "冰糖"
  | "茉莉"
  | "苏打"
  | "白桦"
  | "Mia"
  | "Chloe"
  | "Milo"
  | "Dean";

export type TTSVoice = MiMoV2TTSVoice | MiMoV2_5TTSVoice | string;

export interface AudioConfig {
  /** Output audio format. Default: "wav" (or "pcm" when streaming). */
  format?: AudioFormat;
  /** Voice ID or base64-encoded audio sample. */
  voice?: TTSVoice;
  /** Enable intelligent text optimization for TTS. Only for mimo-v2.5-tts-voicedesign. */
  optimize_text_preview?: boolean;
}

// ──────────────────────────────────────────────────────────────────────────────
// Thinking / Reasoning
// ──────────────────────────────────────────────────────────────────────────────

export interface ThinkingConfig {
  type: "enabled" | "disabled";
}

// ──────────────────────────────────────────────────────────────────────────────
// Response Format (Structured Output)
// ──────────────────────────────────────────────────────────────────────────────

export interface ResponseFormatText {
  type: "text";
}

export interface ResponseFormatJSONObject {
  type: "json_object";
}

export interface ResponseFormatJSONSchema {
  type: "json_schema";
  json_schema: {
    name: string;
    description?: string;
    schema?: Record<string, unknown>;
    strict?: boolean;
  };
}

export type ResponseFormat =
  | ResponseFormatText
  | ResponseFormatJSONObject
  | ResponseFormatJSONSchema;

// ──────────────────────────────────────────────────────────────────────────────
// Chat Completion Request
// ──────────────────────────────────────────────────────────────────────────────

export interface ChatCompletionRequest {
  /** Model ID. */
  model: MiMoModel;
  /** Conversation messages. */
  messages: Message[];
  /** Sampling temperature (0–1.5). */
  temperature?: number;
  /** Nucleus sampling threshold (0.01–1.0). */
  top_p?: number;
  /** Max tokens to generate (including reasoning tokens). */
  max_completion_tokens?: number;
  /** Sequences that stop generation (max 4). */
  stop?: string | string[] | null;
  /** Frequency penalty (−2.0 to 2.0). */
  frequency_penalty?: number;
  /** Presence penalty (−2.0 to 2.0). */
  presence_penalty?: number;
  /** Whether to stream the response. */
  stream?: boolean;
  /** Response format for structured output. */
  response_format?: ResponseFormat;
  /** Tools the model may call. */
  tools?: (Tool | WebSearchTool)[];
  /** Controls tool selection. */
  tool_choice?: ToolChoice;
  /** Audio output configuration (TTS models only). */
  audio?: AudioConfig;
  /** Thinking/reasoning configuration. */
  thinking?: ThinkingConfig;
  /** A unique identifier representing your end-user. */
  user?: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// Chat Completion Response (non-streaming)
// ──────────────────────────────────────────────────────────────────────────────

export interface WebSearchAnnotation {
  type?: string;
  title?: string;
  url?: string;
  site_name?: string;
  summary?: string;
  logo_url?: string;
  publish_time?: string;
}

export interface AudioResponse {
  id: string;
  data: string;
  expires_at: number | null;
  transcript: string | null;
}

export interface ChoiceMessage {
  role: "assistant";
  content: string | null;
  /** Reasoning/thinking content (only in thinking mode). */
  reasoning_content?: string | null;
  tool_calls?: ToolCall[] | null;
  /** Web search URL annotations. */
  annotations?: WebSearchAnnotation[] | null;
  /** Audio response data (TTS models). */
  audio?: AudioResponse | null;
  /** Optimized TTS text preview (when optimize_text_preview is true). */
  final_text_preview?: string | null;
  error_message?: string | null;
}

export interface Choice {
  index: number;
  message: ChoiceMessage;
  finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "repetition_truncation" | string | null;
}

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  completion_tokens_details?: {
    reasoning_tokens?: number;
  };
  prompt_tokens_details?: {
    cached_tokens?: number;
    audio_tokens?: number;
    image_tokens?: number;
    video_tokens?: number;
  } | null;
  web_search_usage?: {
    tool_usage?: number;
    page_usage?: number;
  };
}

export interface ChatCompletion {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: Choice[];
  usage: Usage | null;
}

// ──────────────────────────────────────────────────────────────────────────────
// Chat Completion Response (streaming)
// ──────────────────────────────────────────────────────────────────────────────

export interface ChoiceDelta {
  role?: "assistant";
  content?: string | null;
  reasoning_content?: string | null;
  tool_calls?: (ToolCall & { index: number })[];
  annotations?: WebSearchAnnotation[] | null;
  audio?: AudioResponse | null;
  final_text_preview?: string | null;
  error_message?: string | null;
}

export interface ChoiceChunk {
  index: number;
  delta: ChoiceDelta;
  finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "repetition_truncation" | string | null;
}

export interface ChatCompletionChunk {
  id: string;
  object: "chat.completion.chunk";
  created: number;
  model: string;
  choices: ChoiceChunk[];
  usage: Usage | null;
}

// ──────────────────────────────────────────────────────────────────────────────
// Anthropic-compatible types
// ──────────────────────────────────────────────────────────────────────────────

export namespace Anthropic {
  export type ContentBlock =
    | { type: "text"; text: string }
    | { type: "thinking"; thinking: string }
    | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
    | { type: "tool_result"; tool_use_id: string; content?: string | ContentBlock[]; is_error?: boolean }
    | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

  export interface MessageParam {
    role: "user" | "assistant";
    content: string | ContentBlock[];
  }

  export interface Tool {
    name: string;
    description?: string;
    type?: "custom";
    input_schema: {
      type: "object";
      properties?: Record<string, unknown> | null;
      required?: string[] | null;
    };
  }

  export interface ToolChoice {
    type: "auto";
    disable_parallel_tool_use?: boolean;
  }

  export interface ThinkingConfig {
    type: "enabled" | "disabled";
  }

  export interface MessageRequest {
    model: MiMoModel;
    messages: MessageParam[];
    max_tokens: number;
    system?: string | { type: "text"; text: string }[];
    temperature?: number;
    top_p?: number;
    stop_sequences?: string[] | null;
    stream?: boolean;
    thinking?: ThinkingConfig;
    tools?: Tool[];
    tool_choice?: ToolChoice;
  }

  export interface Usage {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
  }

  export interface Message {
    id: string;
    type: "message";
    role: "assistant";
    model: string;
    stop_reason: "end_turn" | "max_tokens" | "tool_use" | "content_filter" | "repetition_truncation" | null;
    content: ContentBlock[];
    usage: Usage;
  }

  // Streaming types
  export type StreamEvent =
    | { type: "message_start"; message: Message }
    | { type: "content_block_start"; index: number; content_block: ContentBlock }
    | { type: "content_block_delta"; index: number; delta: ContentBlockDelta }
    | { type: "content_block_stop"; index: number }
    | { type: "message_delta"; delta: { stop_reason: string | null; stop_sequence?: string | null }; usage?: Usage }
    | { type: "message_stop" };

  export type ContentBlockDelta =
    | { type: "text_delta"; text: string }
    | { type: "thinking_delta"; thinking: string }
    | { type: "input_json_delta"; partial_json: string };
}

// ──────────────────────────────────────────────────────────────────────────────
// API Error
// ──────────────────────────────────────────────────────────────────────────────

export interface MiMoErrorResponse {
  error: {
    message: string;
    type: string;
    code: string;
  };
}
