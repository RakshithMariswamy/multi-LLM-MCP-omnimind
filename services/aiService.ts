/**
 * aiService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Strategy-pattern AI provider wrapper.
 * Supports any OpenAI-compatible endpoint (OpenAI, Anthropic via proxy,
 * Together AI, Ollama, etc.).
 *
 * MEMORY TIERS implemented here:
 *
 *   IN-CONTEXT MEMORY:
 *     The `messages` array passed in IS the in-context memory.  The caller
 *     (useChat hook) applies a sliding-window trim before calling this service.
 *
 *   IN-WEIGHTS MEMORY:
 *     The system prompt injected at position [0] of the messages array
 *     instructs the model to "rely on its internal knowledge".  The model's
 *     training data (its weights) is the implicit knowledge store.
 *
 *   IN-CACHE MEMORY:
 *     When `supportsPromptCaching` is true (Anthropic endpoints), we add
 *     the `anthropic-beta: prompt-caching-2024-07-31` header and inject
 *     `cache_control` markers on the system prompt.  This lets Anthropic
 *     cache the KV state of the system prompt across calls, reducing TTFT
 *     for long system prompts by up to 90%.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type {
  ModelConfig,
  OpenAIChatRequest,
  OpenAIChatMessage,
  OpenAITool,
  StreamChunk,
  ToolCall,
} from "@/types";
import { createParser } from "eventsource-parser";

// ── Request builder ──────────────────────────────────────────────────────────

export function buildChatRequest(
  model: ModelConfig,
  messages: OpenAIChatMessage[],
  tools: OpenAITool[],
  systemPrompt: string
): { url: string; headers: HeadersInit; body: OpenAIChatRequest } {
  const url = `${model.endpoint.replace(/\/$/, "")}/chat/completions`;

  // ── IN-WEIGHTS MEMORY: inject the system prompt ──────────────────────────
  // The system message tells the model to leverage its training knowledge.
  // This is the "In-Weights" tier: static knowledge baked into model params.
  const systemMessage: OpenAIChatMessage = {
    role: "system",
    content: systemPrompt,
  };

  const allMessages: OpenAIChatMessage[] = [systemMessage, ...messages];

  const body: OpenAIChatRequest = {
    model: model.modelId ?? model.name,
    messages: allMessages,
    stream: true,
    ...(tools.length > 0 ? { tools, tool_choice: "auto" } : {}),
  };

  // ── IN-CACHE MEMORY: add Anthropic prompt-caching headers ────────────────
  // When the endpoint is Anthropic-compatible and caching is enabled, we
  // signal the API to cache the KV representation of the system prompt.
  // On subsequent calls with the same prompt prefix the model skips re-
  // encoding it, dramatically cutting latency for long system prompts.
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${model.apiKey}`,
  };

  if (model.supportsPromptCaching) {
    headers["anthropic-beta"] = "prompt-caching-2024-07-31";
    // Anthropic expects cache_control on the last static message before dynamic turns
    (systemMessage as unknown as Record<string, unknown>)["cache_control"] = {
      type: "ephemeral",
    };
  }

  return { url, headers, body };
}

// ── Streaming parser ─────────────────────────────────────────────────────────

export type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "tool_call"; toolCall: ToolCall }
  | { type: "done" }
  | { type: "error"; message: string };

/**
 * Stream an AI response from an OpenAI-compatible endpoint.
 * Yields StreamEvent objects via an async generator so the caller can update
 * the UI incrementally without blocking.
 */
export async function* streamChatCompletion(
  model: ModelConfig,
  messages: OpenAIChatMessage[],
  tools: OpenAITool[],
  systemPrompt: string,
  abortSignal?: AbortSignal
): AsyncGenerator<StreamEvent> {
  const { url, headers, body } = buildChatRequest(
    model,
    messages,
    tools,
    systemPrompt
  );

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: abortSignal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      yield { type: "done" };
      return;
    }
    yield {
      type: "error",
      message: `Network error: ${(err as Error).message}`,
    };
    return;
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (response.status === 401) {
      yield {
        type: "error",
        message: "401 Unauthorized — please update your API key in Settings.",
      };
    } else {
      yield {
        type: "error",
        message: `API error ${response.status}: ${text.slice(0, 200)}`,
      };
    }
    return;
  }

  if (!response.body) {
    yield { type: "error", message: "No response body received." };
    return;
  }

  // Accumulate partial tool_call chunks across SSE events
  const partialToolCalls: Record<
    number,
    { id: string; name: string; args: string }
  > = {};

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  // Use eventsource-parser to handle chunked SSE correctly
  const parser = createParser((event) => {
    if (!("data" in event)) return;
    if (event.data === "[DONE]") return;
    try {
      const chunk: StreamChunk = JSON.parse(event.data);
      const choice = chunk.choices?.[0];
      if (!choice) return;

      const delta = choice.delta;

      // ── Text delta ──
      if (delta.content) {
        pendingEvents.push({ type: "delta", text: delta.content });
      }

      // ── Tool call delta ──
      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          if (!partialToolCalls[tc.index]) {
            partialToolCalls[tc.index] = {
              id: tc.id ?? "",
              name: tc.function?.name ?? "",
              args: "",
            };
          }
          const partial = partialToolCalls[tc.index];
          if (tc.id) partial.id = tc.id;
          if (tc.function?.name) partial.name = tc.function.name;
          if (tc.function?.arguments) partial.args += tc.function.arguments;
        }
      }

      // ── Finish: flush completed tool calls ──
      if (choice.finish_reason === "tool_calls") {
        for (const [, partial] of Object.entries(partialToolCalls)) {
          pendingEvents.push({
            type: "tool_call",
            toolCall: {
              id: partial.id,
              type: "function",
              function: { name: partial.name, arguments: partial.args },
            },
          });
        }
      }
    } catch {
      // Ignore malformed SSE chunks
    }
  });

  const pendingEvents: StreamEvent[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.feed(decoder.decode(value, { stream: true }));
      // Drain any events produced by the parser
      while (pendingEvents.length > 0) {
        yield pendingEvents.shift()!;
      }
    }
    // Final drain
    while (pendingEvents.length > 0) {
      yield pendingEvents.shift()!;
    }
    yield { type: "done" };
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      yield { type: "done" };
    } else {
      yield {
        type: "error",
        message: `Stream error: ${(err as Error).message}`,
      };
    }
  }
}

// ── Sliding window context trimmer ───────────────────────────────────────────

/**
 * MEMORY TIER — IN-CONTEXT MEMORY (trimming)
 *
 * When a conversation grows longer than the model's context window we must
 * trim older messages.  Strategy:
 *  1. Always keep the system prompt (injected by buildChatRequest).
 *  2. Keep the most recent `maxMessages` turns.
 *  3. If even that is too large (by rough token estimate), drop the oldest
 *     non-system messages one at a time until we fit.
 *
 * The full history is still held in the Zustand store and displayed in the UI.
 */
export function applyContextWindow(
  messages: OpenAIChatMessage[],
  maxMessages: number,
  contextWindowTokens: number
): OpenAIChatMessage[] {
  // Trim by message count first
  let trimmed =
    messages.length > maxMessages
      ? messages.slice(messages.length - maxMessages)
      : [...messages];

  // Rough token estimate — drop oldest until we fit
  const estimateTokens = (m: OpenAIChatMessage) =>
    Math.ceil(((m.content as string) ?? "").length / 4);

  while (
    trimmed.reduce((sum, m) => sum + estimateTokens(m), 0) >
      contextWindowTokens * 0.85 && // leave 15% headroom for the response
    trimmed.length > 1
  ) {
    trimmed = trimmed.slice(1);
  }

  return trimmed;
}
