/**
 * pipelineStore.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Tracks the live state of a single request/response cycle so the
 * RequestFlowPanel can render a real-time visual pipeline.
 *
 * Intentionally NOT persisted — pipeline state is ephemeral per request.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { create } from "zustand";

export type PipelineStage =
  | "idle"
  | "memory"
  | "context"
  | "requesting"
  | "streaming"
  | "tools"
  | "done"
  | "error";

/** Ordered list used to compute step status (done / active / pending) */
export const STAGE_ORDER: PipelineStage[] = [
  "memory",
  "context",
  "requesting",
  "streaming",
  "tools",
  "done",
];

export interface PipelineState {
  stage: PipelineStage;
  /** Which stage the error occurred at (so we can colour the right step red) */
  errorStage: PipelineStage | null;
  startedAt: number | null;
  durationMs: number | null;

  // ── User input ─────────────────────────────────────────────────────────────
  userInput: string;

  // ── Memory tier ────────────────────────────────────────────────────────────
  memoriesTotal: number;
  memoriesInjected: number;

  // ── Context tier ───────────────────────────────────────────────────────────
  messagesInSession: number;
  messagesAfterTrim: number;
  tokenEstimate: number;
  contextBudget: number;

  // ── Request ────────────────────────────────────────────────────────────────
  modelName: string;
  modelId: string;
  provider: string;
  promptCaching: boolean;
  endpoint: string;

  // ── Streaming ──────────────────────────────────────────────────────────────
  firstTokenMs: number | null;

  // ── Tool calls ─────────────────────────────────────────────────────────────
  toolRound: number;
  toolsExecuted: string[];

  // ── Error ──────────────────────────────────────────────────────────────────
  errorMessage: string | null;

  // ── Actions ────────────────────────────────────────────────────────────────
  beginRequest: (params: {
    userInput: string;
    modelName: string;
    modelId: string;
    provider: string;
    promptCaching: boolean;
    endpoint: string;
  }) => void;
  setStage: (stage: PipelineStage) => void;
  recordMemory: (total: number, injected: number) => void;
  recordContext: (before: number, after: number, tokens: number, budget: number) => void;
  recordFirstToken: () => void;
  recordTool: (toolName: string, round: number) => void;
  finish: () => void;
  fail: (atStage: PipelineStage, message: string) => void;
  reset: () => void;
}

export const usePipelineStore = create<PipelineState>()((set, get) => ({
  stage: "idle",
  errorStage: null,
  startedAt: null,
  durationMs: null,
  userInput: "",
  memoriesTotal: 0,
  memoriesInjected: 0,
  messagesInSession: 0,
  messagesAfterTrim: 0,
  tokenEstimate: 0,
  contextBudget: 128_000,
  modelName: "",
  modelId: "",
  provider: "",
  promptCaching: false,
  endpoint: "",
  firstTokenMs: null,
  toolRound: 0,
  toolsExecuted: [],
  errorMessage: null,

  beginRequest: (params) =>
    set({
      stage: "memory",
      errorStage: null,
      startedAt: Date.now(),
      durationMs: null,
      userInput: params.userInput,
      modelName: params.modelName,
      modelId: params.modelId,
      provider: params.provider,
      promptCaching: params.promptCaching,
      endpoint: params.endpoint,
      memoriesTotal: 0,
      memoriesInjected: 0,
      messagesInSession: 0,
      messagesAfterTrim: 0,
      tokenEstimate: 0,
      contextBudget: 128_000,
      firstTokenMs: null,
      toolRound: 0,
      toolsExecuted: [],
      errorMessage: null,
    }),

  setStage: (stage) => set({ stage }),

  recordMemory: (total, injected) =>
    set({ memoriesTotal: total, memoriesInjected: injected }),

  recordContext: (before, after, tokens, budget) =>
    set({
      messagesInSession: before,
      messagesAfterTrim: after,
      tokenEstimate: tokens,
      contextBudget: budget,
    }),

  recordFirstToken: () => {
    const { startedAt, firstTokenMs } = get();
    if (firstTokenMs === null && startedAt !== null) {
      set({ firstTokenMs: Date.now() - startedAt });
    }
  },

  recordTool: (toolName, round) =>
    set((s) => ({
      stage: "tools",
      toolRound: round,
      toolsExecuted: [...s.toolsExecuted, toolName],
    })),

  finish: () =>
    set((s) => ({
      stage: "done",
      durationMs: s.startedAt !== null ? Date.now() - s.startedAt : null,
    })),

  fail: (atStage, message) =>
    set((s) => ({
      stage: "error",
      errorStage: atStage,
      errorMessage: message,
      durationMs: s.startedAt !== null ? Date.now() - s.startedAt : null,
    })),

  reset: () =>
    set({
      stage: "idle",
      errorStage: null,
      startedAt: null,
      durationMs: null,
      userInput: "",
    }),
}));
