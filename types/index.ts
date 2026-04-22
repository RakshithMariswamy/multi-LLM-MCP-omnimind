// ============================================================
// OmniMind — Shared TypeScript types (strict mode)
// ============================================================

// ─── Messages ───────────────────────────────────────────────

export type MessageRole = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface ToolResult {
  tool_call_id: string;
  role: "tool";
  content: string;
}

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  /** Present when the assistant requests tool calls */
  tool_calls?: ToolCall[];
  /** Present for tool result messages */
  tool_call_id?: string;
  /** UI-only: whether this message is currently streaming */
  isStreaming?: boolean;
  /** UI-only: timestamp for display */
  timestamp: number;
}

// ─── Model / Provider ───────────────────────────────────────

export type ModelProvider = "openai" | "anthropic" | "google" | string;

export interface ModelConfig {
  id: string;
  /** Display name shown in the UI */
  name: string;
  /** Actual model identifier sent to the API (falls back to name if omitted) */
  modelId?: string;
  /** Provider grouping for UI organisation */
  provider?: ModelProvider;
  /** Full base URL, e.g. https://api.openai.com/v1 */
  endpoint: string;
  apiKey: string;
  /** Context window size in tokens (used for sliding-window trimming) */
  contextWindow: number;
  /** Whether this provider supports Anthropic prompt-caching headers */
  supportsPromptCaching: boolean;
  /** Whether this is the currently active model */
  isActive: boolean;
}

// ─── MCP ────────────────────────────────────────────────────

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>; // JSON Schema
}

export interface MCPServer {
  id: string;
  url: string;
  name: string;
  status: "connected" | "connecting" | "error" | "disconnected";
  tools: MCPTool[];
  errorMessage?: string;
}

export interface MCPToolCallPayload {
  method: "tools/call";
  params: {
    name: string;
    arguments: Record<string, unknown>;
  };
}

export interface MCPToolCallResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

// ─── Memory ─────────────────────────────────────────────────

export type MemoryType = "external" | "in-context" | "in-weights" | "in-cache";

export interface MemoryEntry {
  id: string;
  content: string;
  metadata: {
    timestamp: string; // ISO 8601
    type: MemoryType;
    tags?: string[];
    sessionId?: string;
  };
}

// ─── Chat Session ───────────────────────────────────────────

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  modelId: string;
}

// ─── Settings ───────────────────────────────────────────────

export interface AppSettings {
  theme: "light" | "dark" | "system";
  /** System prompt injected before every conversation */
  systemPrompt: string;
  /** Maximum messages to keep in the sliding context window */
  contextWindowMessages: number;
  /** Whether to show memory panel by default */
  showMemoryPanel: boolean;
}

// ─── API payloads (OpenAI-compatible) ───────────────────────

export interface OpenAIChatMessage {
  role: string;
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface OpenAITool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OpenAIChatRequest {
  model: string;
  messages: OpenAIChatMessage[];
  stream: boolean;
  tools?: OpenAITool[];
  tool_choice?: "auto" | "none" | "required";
  max_tokens?: number;
  temperature?: number;
}

export interface StreamChunkDelta {
  role?: string;
  content?: string | null;
  tool_calls?: Array<{
    index: number;
    id?: string;
    type?: "function";
    function?: {
      name?: string;
      arguments?: string;
    };
  }>;
}

export interface StreamChunk {
  id: string;
  object: string;
  choices: Array<{
    index: number;
    delta: StreamChunkDelta;
    finish_reason: string | null;
  }>;
}
