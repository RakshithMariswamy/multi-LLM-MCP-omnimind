/**
 * useChat.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Central orchestration hook for the chat experience.
 *
 * This hook wires together all four memory tiers:
 *
 *   IN-CONTEXT MEMORY (Tier 1):
 *     The current session's `messages` array is trimmed to the model's context
 *     window before each API call via `applyContextWindow()`.  The full history
 *     is preserved in the store for display.
 *
 *   EXTERNAL MEMORY (Tier 2):
 *     Before each request, the most relevant external memories are retrieved
 *     and injected as a special system-level context block.  The `useMemory`
 *     hook owns persistence (IndexedDB).
 *
 *   IN-WEIGHTS MEMORY (Tier 3):
 *     Expressed via the system prompt: we tell the model to "rely on your
 *     trained knowledge" for things not explicitly provided.
 *
 *   IN-CACHE MEMORY (Tier 4):
 *     When the active model sets `supportsPromptCaching: true`, the AI service
 *     adds the Anthropic caching header + cache_control marker so the provider
 *     caches the KV state of the system prompt prefix.
 *
 * Tool-calling loop:
 *   After each streaming response, if the model returned tool_calls the hook
 *   fans them out to `useMCP.executeTool()`, collects results, appends them to
 *   the message history, and fires another AI request — repeating until the
 *   model stops requesting tools (or a safety cap is reached).
 * ─────────────────────────────────────────────────────────────────────────────
 */

"use client";

import { useCallback, useRef } from "react";
import { useChatStore } from "@/store/chatStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useMemoryStore } from "@/store/memoryStore";
import { streamChatCompletion, applyContextWindow } from "@/services/aiService";
import { useMCP } from "@/hooks/useMCP";
import { usePipelineStore } from "@/store/pipelineStore";
import type { Message, OpenAIChatMessage, ToolCall } from "@/types";
import { uid } from "@/lib/utils";

const MAX_TOOL_ROUNDS = 5; // safety cap on agentic tool-call loops

export function useChat() {
  const {
    activeSessionId,
    activeSession,
    activeMessages,
    appendMessage,
    updateLastAssistantMessage,
    finalizeMessage,
    createSession,
    setIsGenerating,
    setAbortController,
    isGenerating,
  } = useChatStore();

  const { activeModel, settings } = useSettingsStore();
  const { memories } = useMemoryStore();
  const { executeTool, getOpenAITools } = useMCP();

  // Ref so we can abort inside a closure
  const abortRef = useRef<AbortController | null>(null);

  // ── Stop generation ──────────────────────────────────────────────────────
  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    setIsGenerating(false);
  }, [setIsGenerating]);

  // ── Build context-aware message list ────────────────────────────────────
  const buildContextMessages = useCallback(
    (sessionMessages: Message[], userQuery: string): OpenAIChatMessage[] => {
      // TIER 2 — EXTERNAL MEMORY INJECTION:
      // Search stored memories for anything relevant to the current query.
      // Inject as a hidden assistant-style context block so the model "knows"
      // about past facts without them appearing in the visible message list.
      const pipeline = usePipelineStore.getState();

      // ── Memory search ──────────────────────────────────────────────────────
      pipeline.setStage("memory");
      const relevantMemories = memories
        .filter((m) => {
          const q = userQuery.toLowerCase();
          return m.content.toLowerCase().includes(q.split(" ")[0]);
        })
        .slice(0, 5);
      pipeline.recordMemory(memories.length, relevantMemories.length);

      const memoryContext =
        relevantMemories.length > 0
          ? `\n\n[Recalled Long-Term Memories]\n${relevantMemories
              .map((m) => `• ${m.content}`)
              .join("\n")}\n[End Memories]`
          : "";

      // ── Context trimming ───────────────────────────────────────────────────
      pipeline.setStage("context");
      const model = activeModel();
      const maxMessages = settings.contextWindowMessages;
      const contextTokens = model?.contextWindow ?? 128_000;

      // Convert store messages to OpenAI format, skipping streaming placeholders
      const apiMessages: OpenAIChatMessage[] = sessionMessages
        .filter((m) => !m.isStreaming || m.content)
        .map((m) => ({
          role: m.role,
          content: m.content || null,
          ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
          ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
        }));

      // TIER 1 — IN-CONTEXT MEMORY TRIMMING:
      // Slide the window so we don't exceed the context limit.
      const trimmed = applyContextWindow(apiMessages, maxMessages, contextTokens);

      // Record trimming metrics for the pipeline panel
      const tokenEstimate = trimmed.reduce(
        (sum, m) => sum + Math.ceil(((m.content as string) ?? "").length / 4),
        0
      );
      pipeline.recordContext(apiMessages.length, trimmed.length, tokenEstimate, contextTokens);

      // Append the memory context to the system prompt (done in aiService via
      // settings.systemPrompt + memoryContext suffix passed separately)
      // We attach it to the last user message instead to keep the API structure clean.
      if (memoryContext && trimmed.length > 0) {
        const last = trimmed[trimmed.length - 1];
        if (last.role === "user" && typeof last.content === "string") {
          trimmed[trimmed.length - 1] = {
            ...last,
            content: last.content + memoryContext,
          };
        }
      }

      return trimmed;
    },
    [activeModel, memories, settings.contextWindowMessages]
  );

  // ── Core send function ───────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || isGenerating) return;

      const model = activeModel();
      if (!model) {
        console.error("[useChat] No active model configured.");
        return;
      }

      // Start pipeline tracking
      usePipelineStore.getState().beginRequest({
        userInput: content,
        modelName: model.name,
        modelId:   model.modelId ?? model.name,
        provider:  model.provider ?? "",
        promptCaching: model.supportsPromptCaching,
        endpoint:  model.endpoint,
      });

      // Create a session if none exists
      let sessionId = activeSessionId;
      if (!sessionId) {
        sessionId = createSession(model.id);
      }

      // 1. Append the user message to the store
      const userMessage: Message = {
        id: uid(),
        role: "user",
        content,
        timestamp: Date.now(),
      };
      appendMessage(sessionId, userMessage);

      // 2. Add a streaming placeholder for the assistant
      const assistantId = uid();
      const placeholderMsg: Message = {
        id: assistantId,
        role: "assistant",
        content: "",
        isStreaming: true,
        timestamp: Date.now(),
      };
      appendMessage(sessionId, placeholderMsg);

      // 3. Set up abort controller
      const controller = new AbortController();
      abortRef.current = controller;
      setAbortController(controller);
      setIsGenerating(true);

      // 4. Agentic tool-call loop
      let currentMessages = activeMessages(); // freshly updated store snapshot
      let toolRound = 0;

      try {
        while (toolRound <= MAX_TOOL_ROUNDS) {
          const contextMessages = buildContextMessages(
            currentMessages.filter((m) => !m.isStreaming),
            content
          );
          const tools = getOpenAITools();

          let streamedText = "";
          const streamedToolCalls: ToolCall[] = [];
          let firstDelta = true;

          // 5. Stream the response
          usePipelineStore.getState().setStage("requesting");
          for await (const event of streamChatCompletion(
            model,
            contextMessages,
            tools,
            settings.systemPrompt,
            controller.signal
          )) {
            if (event.type === "delta") {
              if (firstDelta) {
                usePipelineStore.getState().setStage("streaming");
                usePipelineStore.getState().recordFirstToken();
                firstDelta = false;
              }
              streamedText += event.text;
              updateLastAssistantMessage(sessionId, {
                content: streamedText,
                isStreaming: true,
              });
            } else if (event.type === "tool_call") {
              streamedToolCalls.push(event.toolCall);
            } else if (event.type === "error") {
              usePipelineStore.getState().fail("streaming", event.message);
              finalizeMessage(sessionId, assistantId, {
                content: `**Error:** ${event.message}`,
                isStreaming: false,
              });
              setIsGenerating(false);
              return;
            } else if (event.type === "done") {
              break;
            }
          }

          // 6. Finalize the assistant message
          finalizeMessage(sessionId, assistantId, {
            content: streamedText,
            isStreaming: false,
            ...(streamedToolCalls.length > 0
              ? { tool_calls: streamedToolCalls }
              : {}),
          });

          // 7. If no tool calls, we're done
          if (streamedToolCalls.length === 0) {
            usePipelineStore.getState().finish();
            break;
          }

          toolRound++;
          if (toolRound > MAX_TOOL_ROUNDS) {
            appendMessage(sessionId, {
              id: uid(),
              role: "assistant",
              content: "_Maximum tool call rounds reached. Stopping._",
              timestamp: Date.now(),
            });
            break;
          }

          // 8. Execute all tool calls concurrently (handles concurrent tool calls)
          streamedToolCalls.forEach((tc) =>
            usePipelineStore.getState().recordTool(tc.function.name, toolRound)
          );
          const toolResults = await Promise.all(
            streamedToolCalls.map(async (tc) => {
              let args: Record<string, unknown> = {};
              try {
                args = JSON.parse(tc.function.arguments);
              } catch {
                args = {};
              }
              const resultContent = await executeTool(tc.function.name, args);
              return {
                id: uid(),
                role: "tool" as const,
                content: resultContent,
                tool_call_id: tc.id,
                timestamp: Date.now(),
              };
            })
          );

          // 9. Append tool results and add a new assistant placeholder for next round
          for (const tr of toolResults) {
            appendMessage(sessionId, tr);
          }

          // Snapshot fresh messages for next loop iteration
          currentMessages = useChatStore.getState().activeMessages();

          // New assistant placeholder for the follow-up response
          const followUpId = uid();
          appendMessage(sessionId, {
            id: followUpId,
            role: "assistant",
            content: "",
            isStreaming: true,
            timestamp: Date.now(),
          });
        }
      } finally {
        // Mark pipeline done if it wasn't already set by the happy/error path
        const ps = usePipelineStore.getState();
        if (ps.stage !== "done" && ps.stage !== "error") {
          ps.finish();
        }
        setIsGenerating(false);
        abortRef.current = null;
        setAbortController(null);
      }
    },
    [
      isGenerating,
      activeModel,
      activeSessionId,
      createSession,
      appendMessage,
      activeMessages,
      buildContextMessages,
      getOpenAITools,
      settings.systemPrompt,
      updateLastAssistantMessage,
      finalizeMessage,
      executeTool,
      setIsGenerating,
      setAbortController,
    ]
  );

  // ── Regenerate last response ─────────────────────────────────────────────
  const regenerate = useCallback(async () => {
    const session = activeSession();
    if (!session) return;

    // Find the last user message and re-submit it
    const messages = session.messages;
    let lastUserContent = "";
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserContent = messages[i].content;
        break;
      }
    }
    if (!lastUserContent) return;

    // Remove the last assistant message before regenerating
    // (In a real implementation you'd splice the store — simplified here)
    await sendMessage(lastUserContent);
  }, [activeSession, sendMessage]);

  return {
    sendMessage,
    stopGeneration,
    regenerate,
    isGenerating,
    session: activeSession(),
    messages: activeMessages(),
  };
}
