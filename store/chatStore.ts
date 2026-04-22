/**
 * chatStore.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Zustand store for all chat sessions and in-context message history.
 *
 * MEMORY TIER — IN-CONTEXT MEMORY:
 *   The `messages` array of each ChatSession IS the in-context memory.
 *   A sliding-window is applied before each API call (see useChat hook) to
 *   ensure we never exceed the model's context window.  The full history is
 *   preserved in the store so the user can scroll back.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Message, ChatSession } from "@/types";
import { uid, deriveTitle } from "@/lib/utils";

interface ChatState {
  sessions: ChatSession[];
  activeSessionId: string | null;

  // Computed helpers
  activeSession: () => ChatSession | undefined;
  activeMessages: () => Message[];

  // Session management
  createSession: (modelId: string) => string;
  deleteSession: (id: string) => void;
  setActiveSession: (id: string) => void;
  renameSession: (id: string, title: string) => void;

  // Message management
  appendMessage: (sessionId: string, message: Message) => void;
  updateLastAssistantMessage: (sessionId: string, patch: Partial<Message>) => void;
  /** Replace a streaming placeholder with the finalized message */
  finalizeMessage: (sessionId: string, messageId: string, patch: Partial<Message>) => void;
  clearSession: (sessionId: string) => void;

  /** Whether the AI is currently generating a response */
  isGenerating: boolean;
  setIsGenerating: (v: boolean) => void;
  /** AbortController reference for stop-generation */
  abortController: AbortController | null;
  setAbortController: (c: AbortController | null) => void;
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      sessions: [],
      activeSessionId: null,
      isGenerating: false,
      abortController: null,

      activeSession: () =>
        get().sessions.find((s) => s.id === get().activeSessionId),

      activeMessages: () =>
        get().sessions.find((s) => s.id === get().activeSessionId)?.messages ?? [],

      createSession: (modelId) => {
        const id = uid();
        const session: ChatSession = {
          id,
          title: "New Chat",
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          modelId,
        };
        set((state) => ({
          sessions: [session, ...state.sessions],
          activeSessionId: id,
        }));
        return id;
      },

      deleteSession: (id) =>
        set((state) => {
          const sessions = state.sessions.filter((s) => s.id !== id);
          const activeSessionId =
            state.activeSessionId === id
              ? (sessions[0]?.id ?? null)
              : state.activeSessionId;
          return { sessions, activeSessionId };
        }),

      setActiveSession: (id) => set({ activeSessionId: id }),

      renameSession: (id, title) =>
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === id ? { ...s, title } : s
          ),
        })),

      appendMessage: (sessionId, message) =>
        set((state) => ({
          sessions: state.sessions.map((s) => {
            if (s.id !== sessionId) return s;
            // Auto-set title from first user message
            const title =
              s.messages.length === 0 && message.role === "user"
                ? deriveTitle(message.content)
                : s.title;
            return {
              ...s,
              title,
              messages: [...s.messages, message],
              updatedAt: Date.now(),
            };
          }),
        })),

      updateLastAssistantMessage: (sessionId, patch) =>
        set((state) => ({
          sessions: state.sessions.map((s) => {
            if (s.id !== sessionId) return s;
            const messages = [...s.messages];
            for (let i = messages.length - 1; i >= 0; i--) {
              if (messages[i].role === "assistant") {
                messages[i] = { ...messages[i], ...patch };
                break;
              }
            }
            return { ...s, messages, updatedAt: Date.now() };
          }),
        })),

      finalizeMessage: (sessionId, messageId, patch) =>
        set((state) => ({
          sessions: state.sessions.map((s) => {
            if (s.id !== sessionId) return s;
            return {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId ? { ...m, ...patch } : m
              ),
              updatedAt: Date.now(),
            };
          }),
        })),

      clearSession: (sessionId) =>
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId
              ? { ...s, messages: [], title: "New Chat", updatedAt: Date.now() }
              : s
          ),
        })),

      setIsGenerating: (v) => set({ isGenerating: v }),
      setAbortController: (c) => set({ abortController: c }),
    }),
    {
      name: "omnimind-chats",
      // Persist sessions only; runtime state is excluded
      partialize: (state) => ({ sessions: state.sessions, activeSessionId: state.activeSessionId }),
    }
  )
);
